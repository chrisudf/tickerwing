import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { KeyboardAvoid, KeyboardTextInput } from '@/components/keyboard';
import { PasswordInput } from '@/components/password-input';
import { PrivacyLink } from '@/components/privacy-link';
import { Button, T } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, fetchAuthConfig, normalizeServerUrl, type AuthConfig } from '@/lib/api';
import { GoogleCancelled, googleAvailable, googleIdToken } from '@/lib/google';
import { defaultServer, pinnedServer, serverUrlProblem } from '@/lib/server';
import { useSession } from '@/lib/session';

type Mode = 'password' | 'register' | 'token' | 'reset' | 'google' | 'verify';

/**
 * 打开就是密码登录（加上 Google，服务器开了的话）。注册、用 token、重置密码都从下面的文字链接进，
 * 各自带一个「返回登录」：被邀请来的人大多只用得到第一屏。
 */
const MODES: Record<Mode, { title: string; submit: string; hint: string }> = {
  password: { title: '登录', submit: '登录', hint: '用注册时设的用户名和密码。' },
  register: {
    title: '注册',
    submit: '注册并登录',
    hint: '需要一个邀请码，找管理员要。用户名和密码自己设。',
  },
  token: {
    title: '用 token 登录',
    submit: '登录',
    hint: 'token 是在服务器上用命令行发的，给自己架服务器的人用。',
  },
  reset: {
    title: '重置密码',
    submit: '设新密码并登录',
    hint: '找管理员要一个重置码（15 分钟内有效），填上用户名、重置码和新密码。别的设备会全部退出登录。',
  },
  google: {
    title: '注册',
    submit: '注册并登录',
    hint: '这个 Google 账号还没有注册过：填管理员给的邀请码，再起一个用户名。以后点「用 Google 登录」就能进来。',
  },
  // 注册要先验邮箱时的第二步：填邮件里的验证码
  verify: { title: '注册', submit: '验证并登录', hint: '' },
};

/** 服务器能发邮件时，重置页的说明换成这个 */
const RESET_MAIL_HINT =
  '填用户名或绑定的邮箱，点「发重置码到邮箱」；收到后填上重置码和新密码。' +
  '没绑邮箱的，找管理员要重置码。别的设备会全部退出登录。';

/** 服务器要先验邮箱时，注册页的说明和按钮换成这个 */
const REGISTER_EMAIL = {
  submit: '发验证码到邮箱',
  hint: '需要一个邀请码（找服务器的管理员要）和一个邮箱：先发验证码到邮箱，填对了账号才建好。',
};

/** 两封注册验证码至少隔这么久（服务器也这么限） */
const RESEND_SECONDS = 60;

export default function LoginScreen() {
  const theme = useTheme();
  const {
    signInWithPassword,
    register,
    startSignup,
    verifySignup,
    resetPassword,
    signInWithGoogle,
    forgotPassword,
    signInWithToken,
  } = useSession();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [mode, setMode] = useState<Mode>('password');
  // 正式包的服务器地址是写死的，不显示输入框（原因见 lib/server.ts）
  const pinned = pinnedServer();
  const [typedUrl, setTypedUrl] = useState(defaultServer());
  const serverUrl = pinned ?? typedUrl;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [invite, setInvite] = useState('');
  const [token, setToken] = useState('');
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  /** 注册验证码发到了哪个邮箱（服务器规范化过的）、还要等几秒才能再发 */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  /** 服务器开了哪些登录方式，连同是哪个地址问到的：地址一改，旧的就不算数 */
  const [fetched, setFetched] = useState<{ url: string; config: AuthConfig } | null>(null);
  const config = fetched && fetched.url === normalizeServerUrl(serverUrl) ? fetched.config : null;
  /** 首次 Google 登录要补邀请码时，先把拿到的 ID token 留着 */
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const signupEmail = !!config?.signup_email;
  const current = mode === 'register' && signupEmail ? { ...MODES.register, ...REGISTER_EMAIL } : MODES[mode];
  const newPassword = mode === 'register' || mode === 'reset';
  const canGoogle = !!config?.google_client_id && googleAvailable();
  const switchTo = (m: Mode) => {
    setMode(m);
    setError(null);
    setInfo(null);
  };

  // 填验证码时每秒走一下「重新发送」的倒计时
  useEffect(() => {
    if (mode !== 'verify' || resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [mode, resendIn]);

  // 服务器开了哪些登录方式：地址改了等一下再问，问不到就当都没开。
  // 不合规矩的地址（非本机的明文 http）连问都不问
  useEffect(() => {
    const url = normalizeServerUrl(serverUrl);
    if (serverUrlProblem(url)) return;
    let alive = true;
    const t = setTimeout(() => {
      fetchAuthConfig(url)
        .then((c) => alive && setFetched({ url, config: c }))
        .catch(() => {});
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [serverUrl]);

  const google = async () => {
    if (!config?.google_client_id) return;
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const idToken = await googleIdToken(config.google_client_id);
      try {
        await signInWithGoogle(serverUrl, idToken);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'need_invite') {
          setGoogleToken(idToken);
          switchTo('google');
          setBusy(false);
          return;
        }
        throw e;
      }
    } catch (e) {
      if (!(e instanceof GoogleCancelled)) setError(e instanceof Error ? e.message : 'Google 登录失败');
      setBusy(false);
    }
  };

  const sendResetMail = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const minutes = await forgotPassword(serverUrl, username);
      setInfo(`如果这个账号绑了邮箱，重置码已经发过去了（${minutes} 分钟内有效，也看看垃圾邮件）。`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '发送失败');
    } finally {
      setBusy(false);
    }
  };

  /** 邮箱注册：发验证码，成功就切到填码那一步 */
  const sendSignupCode = async () => {
    const r = await startSignup(serverUrl, invite, username, password, email);
    setSentTo(r.sent);
    setResendIn(RESEND_SECONDS);
    setCode('');
    switchTo('verify');
    setInfo(`验证码已发到 ${r.sent}（${r.minutes} 分钟内有效，没收到看看垃圾邮件）。`);
    setBusy(false);
  };

  const resendSignupCode = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await sendSignupCode();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '发送失败');
      setBusy(false);
    }
  };

  const submit = async () => {
    setError(null);
    if (newPassword && password !== confirm) {
      setError('两次输入的密码不一样');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'password') await signInWithPassword(serverUrl, username, password);
      else if (mode === 'register' && signupEmail) {
        await sendSignupCode();
        return;
      } else if (mode === 'register') {
        try {
          await register(serverUrl, invite, username, password);
        } catch (e) {
          // 服务器要先验邮箱，但登录页还没问到（或没问成）它的设置：就地换成邮箱注册
          if (e instanceof ApiError && e.code === 'need_email') {
            const url = normalizeServerUrl(serverUrl);
            if (url)
              setFetched({
                url,
                config: { google_client_id: config?.google_client_id ?? null, mail: true, signup_email: true },
              });
            setError('现在注册要先验证邮箱：填上邮箱，点「发验证码到邮箱」。');
            setBusy(false);
            return;
          }
          throw e;
        }
      } else if (mode === 'verify') await verifySignup(serverUrl, sentTo ?? '', code);
      else if (mode === 'reset') await resetPassword(serverUrl, username, code, password);
      else if (mode === 'google') await signInWithGoogle(serverUrl, googleToken ?? '', invite, username);
      else await signInWithToken(serverUrl, token);
      // 成功后根布局的守卫会自动切到主界面
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '登录失败');
      setBusy(false);
    }
  };

  const input = [styles.input, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }];
  const labelled = (label: string, child: React.ReactNode) => (
    <View style={styles.field}>
      <T variant="small" color="textSecondary">
        {label}
      </T>
      {child}
    </View>
  );
  const field = (
    label: string,
    value: string,
    onChange: (v: string) => void,
    extra: Partial<React.ComponentProps<typeof TextInput>> = {},
  ) =>
    labelled(
      label,
      <KeyboardTextInput
        style={input}
        value={value}
        onChangeText={onChange}
        placeholderTextColor={theme.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={label}
        {...extra}
      />,
    );
  /** 密码、token：默认遮住，右边可以点「显示」 */
  const secret = (
    label: string,
    value: string,
    onChange: (v: string) => void,
    extra: Partial<React.ComponentProps<typeof TextInput>> = {},
  ) =>
    labelled(
      label,
      <PasswordInput
        style={input}
        value={value}
        onChangeText={onChange}
        placeholderTextColor={theme.textMuted}
        accessibilityLabel={label}
        {...extra}
      />,
    );
  const link = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}>
      <T variant="small" color="accent">
        {label}
      </T>
    </Pressable>
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <KeyboardAvoid scrollRef={scrollRef}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets>
          <View style={styles.brand}>
            <Image source={require('@/assets/images/logo.png')} style={styles.brandLogo} contentFit="contain" />
            <T variant="heading" style={styles.brandName}>
              TickerWing
            </T>
          </View>
          <T variant="display">{current.title}</T>
          {current.hint ? (
            <T color="textSecondary">{mode === 'reset' && config?.mail ? RESET_MAIL_HINT : current.hint}</T>
          ) : null}

          {pinned || mode === 'verify'
            ? null
            : field('服务器地址', typedUrl, setTypedUrl, { placeholder: 'https://example.com', keyboardType: 'url' })}

          {mode === 'register' || mode === 'google'
            ? field('邀请码', invite, setInvite, { placeholder: '管理员给的那一串' })
            : null}
          {mode !== 'token' && mode !== 'verify'
            ? field(mode === 'reset' && config?.mail ? '用户名或邮箱' : '用户名', username, setUsername, {
                placeholder: mode === 'register' || mode === 'google' ? '3–32 位，字母、数字和 . _ -' : undefined,
                autoComplete: 'username',
                textContentType: 'username',
                keyboardType: mode === 'reset' && config?.mail ? 'email-address' : 'default',
              })
            : null}
          {mode === 'register' && signupEmail
            ? field('邮箱', email, setEmail, {
                placeholder: '收验证码用，以后忘了密码也发到这里',
                keyboardType: 'email-address',
                autoComplete: 'email',
                textContentType: 'emailAddress',
              })
            : null}
          {mode === 'verify'
            ? field('验证码', code, setCode, {
                placeholder: '邮件里的 6 位数字',
                keyboardType: 'number-pad',
                autoComplete: 'one-time-code',
                textContentType: 'oneTimeCode',
                onSubmitEditing: submit,
              })
            : null}
          {mode === 'reset' && config?.mail ? (
            <Button title="发重置码到邮箱" kind="secondary" onPress={sendResetMail} disabled={busy} />
          ) : null}
          {mode === 'reset'
            ? field('重置码', code, setCode, {
                placeholder: '8 位，不分大小写',
                autoCapitalize: 'characters',
                autoComplete: 'one-time-code',
                textContentType: 'oneTimeCode',
              })
            : null}
          {mode !== 'token' && mode !== 'google' && mode !== 'verify'
            ? secret(mode === 'reset' ? '新密码' : '密码', password, setPassword, {
                placeholder: newPassword ? '至少 8 位' : undefined,
                autoComplete: newPassword ? 'new-password' : 'current-password',
                textContentType: newPassword ? 'newPassword' : 'password',
                onSubmitEditing: mode === 'password' ? submit : undefined,
              })
            : null}
          {newPassword
            ? secret('再输一次密码', confirm, setConfirm, {
                autoComplete: 'new-password',
                textContentType: 'newPassword',
                onSubmitEditing: submit,
              })
            : null}
          {mode === 'token'
            ? secret('Token', token, setToken, { placeholder: '粘贴 token', onSubmitEditing: submit })
            : null}

          {error ? <T color="down">{error}</T> : null}
          {info ? <T color="textSecondary">{info}</T> : null}
          <Button title={current.submit} onPress={submit} busy={busy} />
          {mode === 'verify' ? (
            <Button
              title={resendIn > 0 ? `重新发送（${resendIn} 秒）` : '重新发送验证码'}
              kind="secondary"
              onPress={resendSignupCode}
              disabled={resendIn > 0}
              busy={busy}
            />
          ) : null}
          {canGoogle && (mode === 'password' || mode === 'register') ? (
            <Button title="用 Google 登录" kind="secondary" onPress={google} disabled={busy} />
          ) : null}

          {mode === 'password' ? (
            <View style={styles.links}>
              {link(config?.mail ? '忘记密码？用邮箱重置' : '忘记密码？找管理员要一个重置码', () =>
                switchTo('reset'),
              )}
              {link('有邀请码？注册', () => switchTo('register'))}
              {link('用 token 登录', () => switchTo('token'))}
            </View>
          ) : mode === 'verify' ? (
            <View style={styles.links}>
              {link('邮箱填错了？返回修改', () => switchTo('register'))}
              {link('返回登录', () => switchTo('password'))}
            </View>
          ) : (
            <View style={styles.links}>{link('返回登录', () => switchTo('password'))}</View>
          )}
          {/* 注册前就要能看到隐私政策（两家应用商店都这么要求） */}
          <PrivacyLink serverUrl={serverUrl} />
        </ScrollView>
      </KeyboardAvoid>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: Spacing.two },
  brandLogo: { width: 40, height: 40 },
  brandName: { fontSize: 20, letterSpacing: -0.3 },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  field: { gap: Spacing.one },
  links: { gap: Spacing.three, alignItems: 'flex-start', marginTop: Spacing.one },
  input: {
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
});
