import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import LoginScreen from '@/app/login';
import { ApiError, type AuthConfig } from '@/lib/api';

// 登录页只用到 session 里的这几个动作；换成记录调用的假函数
const mockSession = {
  signInWithPassword: jest.fn(async () => {}),
  register: jest.fn(async (..._a: unknown[]) => {}),
  startSignup: jest.fn(async (..._a: unknown[]) => ({ sent: 'mom@example.com', minutes: 30 })),
  verifySignup: jest.fn(async (..._a: unknown[]) => {}),
  resetPassword: jest.fn(async () => {}),
  signInWithGoogle: jest.fn(async () => {}),
  forgotPassword: jest.fn(async () => 15),
  signInWithToken: jest.fn(async () => {}),
};
jest.mock('@/lib/session', () => ({ useSession: () => mockSession }));

let mockConfig: AuthConfig = { google_client_id: null, mail: false };
jest.mock('@/lib/api', () => {
  const actual = jest.requireActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...actual, fetchAuthConfig: async () => mockConfig };
});
jest.mock('@/lib/google', () => ({
  GoogleCancelled: class extends Error {},
  googleAvailable: () => false,
  googleIdToken: async () => '',
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const SERVER = 'https://example.test';

beforeEach(() => {
  for (const f of Object.values(mockSession)) f.mockClear();
});

/** 填好服务器地址、切到注册页，等登录页问完服务器设置（地址改了 400ms 后才问） */
async function openRegister() {
  await render(<LoginScreen />);
  await fireEvent.changeText(screen.getByLabelText('服务器地址'), SERVER);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 500));
  });
  // 登录页只有一屏登录，注册从下面的文字链接进
  await fireEvent.press(screen.getByLabelText('有邀请码？注册'));
}

async function fillCommon() {
  await fireEvent.changeText(screen.getByLabelText('邀请码'), 'inv-123');
  await fireEvent.changeText(screen.getByLabelText('用户名'), 'mom');
  await fireEvent.changeText(screen.getByLabelText('密码'), 'longpassword1');
  await fireEvent.changeText(screen.getByLabelText('再输一次密码'), 'longpassword1');
}

describe('邮箱注册', () => {
  test('服务器要先验邮箱：填邮箱 → 发码 → 填码才登录', async () => {
    mockConfig = { google_client_id: null, mail: true, signup_email: true };
    await openRegister();
    await fillCommon();
    await fireEvent.changeText(screen.getByLabelText('邮箱'), 'Mom@Example.com');
    await fireEvent.press(screen.getByLabelText('发验证码到邮箱'));
    expect(mockSession.startSignup).toHaveBeenCalledWith(SERVER, 'inv-123', 'mom', 'longpassword1', 'Mom@Example.com');
    expect(mockSession.register).not.toHaveBeenCalled();
    // 到了填码那一步：只剩验证码，重发要等倒计时
    expect(screen.getByText(/验证码已发到 mom@example.com/)).toBeTruthy();
    expect(screen.queryByLabelText('邀请码')).toBeNull();
    expect(screen.getByLabelText(/重新发送（\d+ 秒）/).props.accessibilityState).toMatchObject({ disabled: true });

    await fireEvent.changeText(screen.getByLabelText('验证码'), '123456');
    await fireEvent.press(screen.getByLabelText('验证并登录'));
    // 用服务器回的（规范化过的）邮箱去验
    expect(mockSession.verifySignup).toHaveBeenCalledWith(SERVER, 'mom@example.com', '123456');
  });

  test('填码那一步：不显示服务器地址和密码，可以回去改邮箱', async () => {
    mockConfig = { google_client_id: null, mail: true, signup_email: true };
    await openRegister();
    await fillCommon();
    await fireEvent.changeText(screen.getByLabelText('邮箱'), 'Mom@Example.com');
    await fireEvent.press(screen.getByLabelText('发验证码到邮箱'));
    expect(screen.queryByLabelText('服务器地址')).toBeNull();
    expect(screen.queryByLabelText('密码')).toBeNull();
    await fireEvent.press(screen.getByLabelText('邮箱填错了？返回修改'));
    // 回到注册页，填过的都还在
    expect(screen.getByLabelText('邮箱').props.value).toBe('Mom@Example.com');
    expect(screen.getByLabelText('邀请码').props.value).toBe('inv-123');
  });

  test('老服务器：不问邮箱，照旧直接注册', async () => {
    mockConfig = { google_client_id: null, mail: false };
    await openRegister();
    expect(screen.queryByLabelText('邮箱')).toBeNull();
    await fillCommon();
    await fireEvent.press(screen.getByLabelText('注册并登录'));
    expect(mockSession.register).toHaveBeenCalledWith(SERVER, 'inv-123', 'mom', 'longpassword1');
    expect(mockSession.startSignup).not.toHaveBeenCalled();
  });

  test('没问到设置、注册时服务器回 need_email：就地换成邮箱注册', async () => {
    mockConfig = { google_client_id: null, mail: false };
    mockSession.register.mockImplementationOnce(async () => {
      throw new ApiError(400, '现在注册要先验证邮箱', 'need_email');
    });
    await openRegister();
    await fillCommon();
    await fireEvent.press(screen.getByLabelText('注册并登录'));
    expect(screen.getByText(/填上邮箱/)).toBeTruthy();
    expect(screen.getByLabelText('邮箱')).toBeTruthy();
    expect(screen.getByLabelText('发验证码到邮箱')).toBeTruthy();
  });
});

describe('隐私政策', () => {
  test('注册页上点得到；服务器地址还没填时不显示', async () => {
    mockConfig = { google_client_id: null, mail: false };
    await render(<LoginScreen />);
    expect(screen.queryByLabelText('隐私政策')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('服务器地址'), SERVER);
    expect(screen.getByLabelText('隐私政策')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('有邀请码？注册'));
    expect(screen.getByLabelText('隐私政策')).toBeTruthy();
  });
});
