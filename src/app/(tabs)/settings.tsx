import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { KeyboardAvoid, KeyboardTextInput } from '@/components/keyboard';
import { PasswordInput } from '@/components/password-input';
import { PrivacyLink } from '@/components/privacy-link';
import { TabScreen, useTabScreenPadding } from '@/components/screen';
import { TimeField } from '@/components/time-field';
import { Button, Card, Divider, SectionTitle, T } from '@/components/ui';
import { Spacing, type ColorConvention } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { sessionLine } from '@/lib/admin';
import type { NotifyPrefs, Quiet, User } from '@/lib/api';
import { setColorConvention, useColorConvention } from '@/lib/color-convention';
import { confirm } from '@/lib/confirm';
import { scanLine } from '@/lib/format';
import { GoogleCancelled, googleAvailable, googleIdToken } from '@/lib/google';
import { pushAvailability } from '@/lib/push';
import {
  type Proof,
  useAlerts,
  useAuthConfig,
  useChangePassword,
  useDeleteAccount,
  useLinkGoogle,
  useMe,
  useNotify,
  useRemoveEmail,
  useRevokeOtherSessions,
  useRevokeSession,
  useSaveNotifyPrefs,
  useSendEmailCode,
  useSessions,
  useThisDeviceRegistered,
  useTogglePush,
  useUnlinkGoogle,
  useVerifyEmail,
  useWatchlist,
} from '@/lib/queries';
import { useSession } from '@/lib/session';

export default function SettingsScreen() {
  const theme = useTheme();
  const padding = useTabScreenPadding();
  const { session, signOut } = useSession();
  const me = useMe();
  const watchlist = useWatchlist();
  const scrollRef = useRef<ScrollViewInstance>(null);

  return (
    <TabScreen>
      <KeyboardAvoid scrollRef={scrollRef}>
        <ScrollView
          ref={scrollRef}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          style={{ backgroundColor: theme.background }}
          contentContainerStyle={[padding, styles.content]}
          contentInsetAdjustmentBehavior="automatic">
          <T variant="display">设置</T>

          <Card>
            <SectionTitle>账号</SectionTitle>
            <Line label="用户" value={me.data?.user.name ?? (me.isPending ? '…' : '—')} />
            <Divider />
            <Line label="服务器" value={session?.serverUrl ?? '—'} />
            <Divider />
            <Line label="数据" value={scanLine(me.data?.scan)} />
            {me.data ? <AccountActions user={me.data.user} /> : null}
          </Card>

          {me.data ? <LoginMethods user={me.data.user} /> : null}

          <SessionsCard />

          {me.data?.user.is_owner ? (
            <Card>
              <SectionTitle>管理</SectionTitle>
              <T variant="small" color="textMuted">
                你是管理员：在这里给家人朋友发邀请码；有人忘了密码，给他生成一个重置码。
              </T>
              <Link href="/admin" asChild>
                <Pressable accessibilityRole="button" accessibilityLabel="邀请和用户" style={styles.link}>
                  <T color="accent">邀请和用户</T>
                </Pressable>
              </Link>
            </Card>
          ) : null}

          <Card>
            <SectionTitle>名单和价值区</SectionTitle>
            <Line
              label="名单"
              value={
                watchlist.data
                  ? `${watchlist.data.rows.length} 只 · ${watchlist.data.custom ? '自己改过' : '跟随默认'}`
                  : '—'
              }
            />
            <Divider />
            <Line
              label="默认价值区"
              value={me.data ? (me.data.default_zones ? '显示' : '不显示，只用自己填的') : '—'}
            />
            <T variant="small" color="textMuted">
              价值区先用默认的；在个股页里可以逐只改成自己的，改了以后状态标签按你的区间算。
            </T>
            <Link href="/edit-watchlist" asChild>
              <Pressable accessibilityRole="button" accessibilityLabel="编辑名单" style={styles.link}>
                <T color="accent">编辑名单</T>
              </Pressable>
            </Link>
          </Card>

          <NotifyCard />

          <DisplayCard />

          <Card>
            <SectionTitle>关于</SectionTitle>
            <View style={styles.brand}>
              <Image source={require('@/assets/images/logo.png')} style={styles.brandLogo} contentFit="contain" />
              <View>
                <T variant="heading">TickerWing</T>
                <T variant="small" color="textMuted">
                  版本 {Constants.expoConfig?.version ?? '—'}
                </T>
              </View>
            </View>
            <Divider />
            {/* 中文断行写成字符串拼接：JSX 里换行会变成一个空格 */}
            <T variant="small" color="textSecondary">
              {'这里的内容是公开数据的整理，不是投资建议：状态、价值区、提醒都是按固定规则算出来的，' +
                '不考虑你的资金、持仓和承受能力。买卖自己判断。'}
            </T>
            <T variant="small" color="textMuted">
              {'财务、申报、内部人交易来自美国证监会（SEC EDGAR）。自选和个股页的现价是第三方行情，' +
                '盘前、盘中、盘后跟着更新，可能有几秒到几分钟的延迟，不能当下单依据。' +
                '状态标签、价值区判断、PE 和提醒按每天开盘后、收盘前的两次扫描算，不随现价实时变。'}
            </T>
            <PrivacyLink serverUrl={session?.serverUrl} />
          </Card>

          <View style={styles.signOut}>
            <Button
              title="退出登录"
              kind="danger"
              onPress={async () => {
                const ok = await confirm({
                  title: '退出登录？',
                  message: '退出后这台设备收不到通知，用同一个账号再登录会自动恢复。再进来要重新输密码。',
                  confirm: '退出',
                  destructive: true,
                });
                if (ok) void signOut();
              }}
            />
          </View>
        </ScrollView>
      </KeyboardAvoid>
    </TabScreen>
  );
}

/** 改密码（没密码的 Google 用户是「设密码」）和删除账号：都要先确认一次是本人 */
function AccountActions({ user }: { user: User }) {
  const theme = useTheme();
  const { forget } = useSession();
  const config = useAuthConfig();
  const [open, setOpen] = useState<'password' | 'delete' | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const changePassword = useChangePassword();
  const deleteAccount = useDeleteAccount();
  const hasPassword = user.has_password;
  const webClientId = config.data?.google_client_id;
  // 没密码的人只能靠绑定的 Google 账号确认身份
  const viaGoogle = !hasPassword && !!user.google && !!webClientId && googleAvailable();

  if (!hasPassword && !viaGoogle) {
    return (
      <T variant="small" color="textMuted">
        {user.google
          ? '这个账号用 Google 注册、没有密码；这个版本的 app 用不了 Google 确认，改密码和删除账号要换新版 app。'
          : '这个账号是在服务器上用命令行建的，没有密码；改密码和删除账号也在服务器上做。'}
      </T>
    );
  }

  const toggle = (which: 'password' | 'delete') => {
    setOpen(open === which ? null : which);
    setCurrent('');
    setNext('');
    setDone(null);
    setGoogleError(null);
    changePassword.reset();
    deleteAccount.reset();
  };
  /** 没密码的人：先弹 Google 选账号拿 ID token 当凭据；取消了什么都不做 */
  const withGoogle = async (run: (idToken: string) => void) => {
    setGoogleError(null);
    try {
      run(await googleIdToken(webClientId!));
    } catch (e) {
      if (!(e instanceof GoogleCancelled))
        setGoogleError(e instanceof Error ? e.message : 'Google 确认失败');
    }
  };
  const input = [
    styles.textInput,
    {
      color: theme.text,
      backgroundColor: theme.background,
      borderColor: theme.border,
    },
  ];
  const passwordField = (
    label: string,
    value: string,
    onChange: (v: string) => void,
    isNew = false,
  ) => (
    <PasswordInput
      style={input}
      value={value}
      onChangeText={onChange}
      placeholder={label}
      placeholderTextColor={theme.textMuted}
      autoComplete={isNew ? 'new-password' : 'current-password'}
      textContentType={isNew ? 'newPassword' : 'password'}
      accessibilityLabel={label}
    />
  );
  const passwordDone = {
    onSuccess: () => {
      setOpen(null);
      setDone(
        hasPassword
          ? '密码改好了。别的设备要用新密码重新登录。'
          : '密码设好了，以后也能用用户名和密码登录。',
      );
    },
  };

  return (
    <>
      <Divider />
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hasPassword ? '修改密码' : '设置密码'}
          onPress={() => toggle('password')}
          hitSlop={8}>
          <T color="accent">{hasPassword ? '修改密码' : '设置密码'}</T>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="删除账号"
          onPress={() => toggle('delete')}
          hitSlop={8}>
          <T color="down">删除账号</T>
        </Pressable>
      </View>
      {done ? <T color="textSecondary">{done}</T> : null}

      {open === 'password' ? (
        <View style={styles.form}>
          {hasPassword ? passwordField('现在的密码', current, setCurrent) : null}
          {passwordField('新密码（至少 8 位）', next, setNext, true)}
          {!hasPassword ? (
            <T variant="small" color="textMuted">
              你是用 Google 注册的，还没有密码：点下面的按钮用 Google 确认一次是本人。
            </T>
          ) : null}
          {changePassword.error ? <T color="down">{changePassword.error.message}</T> : null}
          {googleError ? <T color="down">{googleError}</T> : null}
          <Button
            title={hasPassword ? '改密码' : '用 Google 确认并设密码'}
            busy={changePassword.isPending}
            disabled={(hasPassword && !current) || next.length < 8}
            onPress={() =>
              hasPassword
                ? changePassword.mutate({ old: current, new: next }, passwordDone)
                : void withGoogle((idToken) =>
                    changePassword.mutate({ new: next, id_token: idToken }, passwordDone),
                  )
            }
          />
        </View>
      ) : null}

      {open === 'delete' ? (
        <View style={styles.form}>
          <T color="textSecondary">
            删除后不能恢复：你的名单、自己填的价值区、通知设置和登记的设备都会从服务器上删掉。
          </T>
          {hasPassword ? passwordField('输入密码确认', current, setCurrent) : null}
          {deleteAccount.error ? <T color="down">{deleteAccount.error.message}</T> : null}
          {googleError ? <T color="down">{googleError}</T> : null}
          <Button
            title={hasPassword ? '永久删除账号' : '用 Google 确认并永久删除'}
            kind="danger"
            busy={deleteAccount.isPending}
            disabled={hasPassword && !current}
            // 服务器上已经删干净了，本机只要清掉登录信息
            onPress={() =>
              hasPassword
                ? deleteAccount.mutate({ password: current }, { onSuccess: () => void forget() })
                : void withGoogle((idToken) =>
                    deleteAccount.mutate({ id_token: idToken }, { onSuccess: () => void forget() }),
                  )
            }
          />
        </View>
      ) : null}
    </>
  );
}

/**
 * 登录设备：这个账号现在在哪些设备上登录着。服务器不知道设备型号，只有登录时间和最近使用时间，
 * 靠这两个时间认。可以让某一台退出，或者除了这台全部退出（手机丢了、在别人的设备上登过）。
 * 老服务器没有这个接口，整块不显示。
 */
function SessionsCard() {
  const sessions = useSessions();
  const revoke = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();
  const [done, setDone] = useState<string | null>(null);
  if (!sessions.data) return null;
  const list = sessions.data.sessions;
  const others = list.filter((x) => !x.current).length;
  // 「几小时前」按这份列表取回来的时刻算（每次进设置页都会重新取）
  const nowSec = sessions.dataUpdatedAt / 1000;

  return (
    <Card>
      <SectionTitle>登录设备</SectionTitle>
      {list.map((x, i) => (
        <View key={x.id}>
          {i > 0 ? <Divider /> : null}
          <View style={styles.methodRow}>
            <View style={styles.switchText}>
              <T>{x.current ? '这台设备' : '别的设备'}</T>
              <T variant="small" color="textSecondary">
                {sessionLine(x, nowSec)}
              </T>
            </View>
            {x.current ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`让 ${sessionLine(x, nowSec)} 的设备退出`}
                hitSlop={8}
                disabled={revoke.isPending}
                onPress={async () => {
                  setDone(null);
                  const ok = await confirm({
                    title: '让这台设备退出？',
                    message: `${sessionLine(x, nowSec)}。退出后它要重新登录，也不再收到通知。`,
                    confirm: '退出',
                    destructive: true,
                  });
                  if (ok) revoke.mutate(x.id);
                }}>
                <T color="down">退出</T>
              </Pressable>
            )}
          </View>
        </View>
      ))}
      {revoke.error ? <T color="down">{revoke.error.message}</T> : null}
      {revokeOthers.error ? <T color="down">{revokeOthers.error.message}</T> : null}
      {done ? <T color="textSecondary">{done}</T> : null}
      {others > 0 ? (
        <Button
          title="退出其他所有设备"
          kind="secondary"
          busy={revokeOthers.isPending}
          onPress={async () => {
            setDone(null);
            const ok = await confirm({
              title: '退出其他所有设备？',
              message: `除了这台，另外 ${others} 台都要重新登录。`,
              confirm: '全部退出',
              destructive: true,
            });
            if (ok)
              revokeOthers.mutate(undefined, {
                onSuccess: (r) => setDone(`已让 ${r.revoked} 台设备退出登录。`),
              });
          }}
        />
      ) : null}
      <T variant="small" color="textMuted">
        每登录一次算一台。认不出来的、已经不用的，让它退出；怀疑密码被别人知道了，先改密码。
      </T>
    </Card>
  );
}

type MethodStep = 'bind-google' | 'unbind-google' | 'bind-email' | 'unbind-email';

/**
 * 登录方式：绑定 Google（一点就登录）、绑定邮箱（忘了密码发重置码到这里）。
 *
 * 这四个动作（绑 / 解绑 × Google / 邮箱）改了以后就多了或少了一条进门的路，所以都要再确认
 * 一次是本人，和改密码、删号一样：有密码的输密码；没密码、绑了 Google 的重新点一次 Google；
 * 两样都没有的账号（服务器上用命令行建的）服务器不设这道关，解绑前只弹一次确认框。
 */
function LoginMethods({ user }: { user: User }) {
  const theme = useTheme();
  const config = useAuthConfig();
  const linkGoogle = useLinkGoogle();
  const unlinkGoogle = useUnlinkGoogle();
  const sendCode = useSendEmailCode();
  const verifyEmail = useVerifyEmail();
  const removeEmail = useRemoveEmail();
  const [step, setStep] = useState<MethodStep | null>(null);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  // 从自选页的「绑定邮箱」提醒点过来（?bind=email）：直接展开填邮箱的地方。用完把参数清掉，
  // 不然之后每次切回设置页都会再展开
  const { bind } = useLocalSearchParams<{ bind?: string }>();
  const router = useRouter();
  // 初值是 undefined：第一次从提醒点进来（组件刚挂上、bind 已经是 email）也要展开
  const [seenBind, setSeenBind] = useState<string | undefined>(undefined);
  if (bind !== seenBind) {
    setSeenBind(bind);
    if (bind === 'email') setStep('bind-email');
  }
  useEffect(() => {
    if (bind === 'email') router.setParams({ bind: undefined });
  }, [bind, router]);
  // 老服务器不回这两个字段：整块不显示
  if (user.email === undefined || !config.data) return null;
  const webClientId = config.data.google_client_id;
  const googleOK = !!webClientId && googleAvailable();
  const mail = config.data.mail;
  if (!googleOK && !user.google && !mail && !user.email) return null;

  const hasPassword = user.has_password;
  // 没密码、绑了 Google：靠重新点一次 Google 确认身份
  const viaGoogle = !hasPassword && !!user.google;

  const reset = () => {
    setGoogleError(null);
    setPassword('');
    setCode('');
    linkGoogle.reset();
    unlinkGoogle.reset();
    sendCode.reset();
    verifyEmail.reset();
    removeEmail.reset();
  };
  const close = () => {
    reset();
    setStep(null);
  };
  /** 弹 Google 选账号拿 ID token；取消了回 null，什么都不做 */
  const google = async (): Promise<string | null> => {
    setGoogleError(null);
    if (!googleOK) {
      setGoogleError('这个版本的 app 用不了 Google 确认，要换新版 app。');
      return null;
    }
    try {
      return await googleIdToken(webClientId!);
    } catch (e) {
      if (!(e instanceof GoogleCancelled))
        setGoogleError(e instanceof Error ? e.message : 'Google 确认失败');
      return null;
    }
  };
  /** 这次操作带的凭据。没密码的人先弹 Google；取消了回 null */
  const proof = async (): Promise<Proof | null> => {
    if (hasPassword) return { password };
    if (!viaGoogle) return {};
    const idToken = await google();
    return idToken ? { id_token: idToken } : null;
  };

  const start = async (next: MethodStep) => {
    reset();
    if (step === next) return setStep(null);
    // 有密码的：展开一块输密码的表单。绑邮箱还要填地址，谁都要展开
    if (hasPassword || next === 'bind-email') return setStep(next);
    setStep(null);
    if (next === 'bind-google') {
      // 到这里的是两样都没有的账号：不用再确认，直接选要绑的 Google 账号
      const idToken = await google();
      if (idToken) linkGoogle.mutate({ idToken });
      return;
    }
    // 没密码的人解绑邮箱：先问一句，再用 Google 确认（解绑 Google 要先有密码，走不到这里）
    const ok = await confirm({
      title: '解绑邮箱？',
      message: '解绑后忘了密码就不能自己发重置码了。',
      confirm: '解绑',
      destructive: true,
    });
    if (!ok) return;
    const p = await proof();
    if (p) removeEmail.mutate(p);
  };

  const sendEmailCode = async () => {
    const p = await proof();
    if (p) sendCode.mutate({ email: email.trim(), ...p });
  };

  const input = [
    styles.textInput,
    { color: theme.text, backgroundColor: theme.background, borderColor: theme.border },
  ];
  const passwordField = hasPassword ? (
    <PasswordInput
      style={input}
      value={password}
      onChangeText={setPassword}
      placeholder="输入密码确认是你本人"
      placeholderTextColor={theme.textMuted}
      autoComplete="current-password"
      textContentType="password"
      accessibilityLabel="密码"
    />
  ) : null;
  const cancel = (
    <Pressable accessibilityRole="button" accessibilityLabel="取消" onPress={close} hitSlop={8} style={styles.link}>
      <T color="textSecondary">取消</T>
    </Pressable>
  );
  const error =
    googleError ??
    linkGoogle.error?.message ??
    unlinkGoogle.error?.message ??
    sendCode.error?.message ??
    verifyEmail.error?.message ??
    removeEmail.error?.message;

  return (
    <Card>
      <SectionTitle>登录方式</SectionTitle>
      {googleOK || user.google ? (
        <View style={styles.methodRow}>
          <View style={styles.methodLine}>
            <Line label="Google" value={user.google ?? '未绑定'} />
          </View>
          {user.google && !hasPassword ? (
            // 没密码的人解绑了就登录不了（服务器也会拒）：先设密码
            <T variant="small" color="textMuted">
              先设密码才能解绑
            </T>
          ) : user.google ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="解绑 Google"
              onPress={() => void start('unbind-google')}
              hitSlop={8}>
              <T color="textSecondary">解绑</T>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="绑定 Google"
              onPress={() => void start('bind-google')}
              hitSlop={8}>
              <T color="accent">绑定</T>
            </Pressable>
          )}
        </View>
      ) : null}
      {step === 'bind-google' ? (
        <View style={styles.form}>
          <T variant="small" color="textMuted">
            绑上以后，用那个 Google 账号点一下就能登录这个账号，所以先输一次密码。
          </T>
          {passwordField}
          <Button
            title="选 Google 账号并绑定"
            busy={linkGoogle.isPending}
            disabled={!password}
            onPress={async () => {
              const idToken = await google();
              if (idToken) linkGoogle.mutate({ idToken, password }, { onSuccess: close });
            }}
          />
          {cancel}
        </View>
      ) : null}
      {step === 'unbind-google' ? (
        <View style={styles.form}>
          <T variant="small" color="textMuted">
            解绑后不能再用这个 Google 账号登录，只能用用户名和密码。
          </T>
          {passwordField}
          <Button
            title="解绑 Google"
            kind="danger"
            busy={unlinkGoogle.isPending}
            disabled={!password}
            onPress={() => unlinkGoogle.mutate({ password }, { onSuccess: close })}
          />
          {cancel}
        </View>
      ) : null}
      {mail || user.email ? (
        <>
          <Divider />
          <View style={styles.methodRow}>
            <View style={styles.methodLine}>
              <Line label="邮箱" value={user.email ?? '未绑定'} />
            </View>
            {user.email ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="解绑邮箱"
                onPress={() => void start('unbind-email')}
                hitSlop={8}>
                <T color="textSecondary">解绑</T>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="绑定邮箱"
                onPress={() => void start('bind-email')}
                hitSlop={8}>
                <T color="accent">绑定</T>
              </Pressable>
            )}
          </View>
        </>
      ) : null}
      {step === 'unbind-email' ? (
        <View style={styles.form}>
          <T variant="small" color="textMuted">
            解绑后忘了密码就不能自己发重置码了。
          </T>
          {passwordField}
          <Button
            title="解绑邮箱"
            kind="danger"
            busy={removeEmail.isPending}
            disabled={!password}
            onPress={() => removeEmail.mutate({ password }, { onSuccess: close })}
          />
          {cancel}
        </View>
      ) : null}
      {step === 'bind-email' && !user.email ? (
        <View style={styles.form}>
          <KeyboardTextInput
            style={input}
            value={email}
            onChangeText={setEmail}
            placeholder="邮箱地址"
            placeholderTextColor={theme.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            accessibilityLabel="邮箱地址"
          />
          {passwordField}
          {viaGoogle ? (
            <T variant="small" color="textMuted">
              你还没有密码：发验证码之前会让你用 Google 确认一次是本人。
            </T>
          ) : null}
          <Button
            title={sendCode.data ? '重新发送验证码' : '发送验证码'}
            kind="secondary"
            busy={sendCode.isPending}
            disabled={!email.includes('@') || (hasPassword && !password)}
            onPress={() => void sendEmailCode()}
          />
          {sendCode.data ? (
            <>
              <T variant="small" color="textMuted">
                {`验证码已发到 ${sendCode.data.sent}，${sendCode.data.minutes} 分钟内有效（也看看垃圾邮件）。`}
              </T>
              <KeyboardTextInput
                style={input}
                value={code}
                onChangeText={setCode}
                placeholder="6 位验证码"
                placeholderTextColor={theme.textMuted}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                accessibilityLabel="验证码"
              />
              <Button
                title="确认绑定"
                busy={verifyEmail.isPending}
                disabled={code.trim().length < 6}
                onPress={() => verifyEmail.mutate(code.trim(), { onSuccess: close })}
              />
            </>
          ) : null}
          {cancel}
        </View>
      ) : null}
      {error ? <T color="down">{error}</T> : null}
      <T variant="small" color="textMuted">
        {
          '绑了 Google 以后，登录页点「用 Google 登录」就能进来；绑了邮箱，忘了密码可以自己发重置码。'
        }
      </T>
    </Card>
  );
}

const CATEGORIES: { key: keyof NotifyPrefs; label: string; hint: string }[] = [
  {
    key: 'state',
    label: '状态和价值区',
    hint: '跌破 20 日线、状态变化、进入或跌破价值区',
  },
  { key: 'filing', label: '申报', hint: '近 7 天 8-K 里要紧的' },
  { key: 'insider', label: '内部人买入', hint: '买入的笔数或人数有变化' },
  { key: 'calendar', label: '财报和除息', hint: '提前两天提醒' },
  // 老服务器的设置里没有这一项，那时不显示（见下面的 filter）
  {
    key: 'zone_live',
    label: '盘中进出价值区',
    hint: '按实时价：进入价值区、跌破下沿时马上提醒，不等扫描',
  },
  { key: 'brief', label: '财报速看', hint: '业绩一公布就推：实际数和预期差多少。不等扫描' },
];

function NotifyCard() {
  const theme = useTheme();
  const notify = useNotify();
  const registered = useThisDeviceRegistered();
  const savePrefs = useSaveNotifyPrefs();
  const toggle = useTogglePush();
  const alerts = useAlerts();
  const available = pushAvailability();
  const on = registered.data === true;
  // 下面的开关对账号的所有设备生效：这台收不到、又没有别的设备登记过，或者服务器没开推送，
  // 拨了也没用，先灰掉
  const switchesUseless =
    !!notify.data && (!notify.data.server_enabled || (!available.ok && notify.data.devices === 0));

  return (
    <Card>
      <SectionTitle>通知</SectionTitle>
      <Line
        label="这台设备"
        value={!available.ok ? '不可用' : registered.isPending ? '…' : on ? '已开启' : '未开启'}
      />
      {!available.ok ? (
        <T variant="small" color="textMuted">
          {available.reason}
        </T>
      ) : (
        <Button
          title={on ? '关闭这台设备的通知' : '开启通知'}
          kind={on ? 'secondary' : 'primary'}
          onPress={() => toggle.mutate(!on)}
          busy={toggle.isPending}
        />
      )}
      {toggle.error ? <T color="down">{toggle.error.message}</T> : null}
      {notify.data && !notify.data.server_enabled ? (
        <T variant="small" color="warn">
          服务器还没开推送，现在开了也不会收到。
        </T>
      ) : null}

      <Divider />
      <T variant="small" color="textMuted">
        {switchesUseless
          ? notify.data?.server_enabled
            ? '现在没有能收推送的设备，下面的开关先不用设。'
            : '服务器开推送之前，下面的开关先不用设。'
          : `一份扫描最多推一条。下面的开关对这个账号的所有设备生效${
              notify.data ? `（已登记 ${notify.data.devices} 台）` : ''
            }。`}
      </T>
      {/* 服务器给了哪几类就列哪几类：老服务器没有「盘中进出价值区」「财报速看」 */}
      {CATEGORIES.filter(
        (c) => (c.key !== 'zone_live' && c.key !== 'brief') || notify.data?.prefs[c.key] !== undefined,
      ).map((c) => (
        <View key={c.key} style={styles.switchRow}>
          <View style={styles.switchText}>
            <T>{c.label}</T>
            <T variant="small" color="textMuted">
              {c.hint}
              {c.key === 'zone_live' && notify.data?.alerts_enabled === false
                ? '。服务器还没开盘中提醒，开了也不会推'
                : ''}
            </T>
          </View>
          <Switch
            accessibilityLabel={c.label}
            value={notify.data?.prefs[c.key] ?? false}
            disabled={!notify.data || switchesUseless}
            onValueChange={(value) => savePrefs.mutate({ [c.key]: value })}
            trackColor={{ true: theme.accent, false: theme.backgroundSelected }}
          />
        </View>
      ))}

      {alerts.data?.alerts.length ? (
        <T variant="small" color="textMuted">
          {`另外设了 ${alerts.data.alerts.length} 个价格提醒（${[...new Set(alerts.data.alerts.map((a) => a.ticker))].join('、')}），在各自的个股页里改。价格提醒不受上面几个开关影响。`}
        </T>
      ) : null}

      <Divider />
      <QuietHours
        // 服务器上的值变了（保存成功、别的设备改了）就重起一份草稿
        key={notify.data?.quiet ? `${notify.data.quiet.start}-${notify.data.quiet.end}` : 'off'}
        quiet={notify.data?.quiet ?? null}
        ready={!!notify.data && !switchesUseless}
        busy={savePrefs.isPending}
        onSave={(quiet) => savePrefs.mutate({ quiet })}
      />
      {savePrefs.error ? <T color="down">没保存上：{savePrefs.error.message}</T> : null}
      {notify.error && !notify.data ? <T color="down">{notify.error.message}</T> : null}
    </Card>
  );
}

const DEFAULT_QUIET = { start: '22:00', end: '07:30' };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 这台设备的时区名（Australia/Brisbane 这种）。拿不到就用 UTC，并在界面上写出来。 */
function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function QuietHours({
  quiet,
  ready,
  busy,
  onSave,
}: {
  quiet: Quiet | null;
  ready: boolean;
  busy: boolean;
  onSave: (quiet: Quiet | null) => void;
}) {
  const theme = useTheme();
  const [start, setStart] = useState(quiet?.start ?? DEFAULT_QUIET.start);
  const [end, setEnd] = useState(quiet?.end ?? DEFAULT_QUIET.end);
  const tz = deviceTimeZone();
  const on = quiet !== null;
  const dirty = on && (start !== quiet.start || end !== quiet.end);
  const problem =
    !HHMM.test(start) || !HHMM.test(end)
      ? '时间要写成 HH:MM，比如 22:00'
      : start === end
        ? '开始和结束不能是同一个时间'
        : null;

  return (
    <>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <T>静音时段</T>
          <T variant="small" color="textMuted">
            这段时间里不推，攒到结束再合成一条推
          </T>
        </View>
        <Switch
          accessibilityLabel="静音时段"
          value={on}
          disabled={!ready || busy}
          // 打开时用输入框里现有的时间（默认 22:00–07:30）和这台设备的时区
          onValueChange={(value) => onSave(value && !problem ? { start, end, tz } : null)}
          trackColor={{ true: theme.accent, false: theme.backgroundSelected }}
        />
      </View>
      {on ? (
        <>
          <View style={styles.timeRow}>
            <TimeField value={start} onChange={setStart} label="静音开始时间" />
            <T color="textMuted">到</T>
            <TimeField value={end} onChange={setEnd} label="静音结束时间" />
            {dirty ? (
              <View style={styles.timeSave}>
                <Button
                  title="保存"
                  onPress={() => onSave({ start, end, tz })}
                  disabled={!!problem}
                  busy={busy}
                />
              </View>
            ) : null}
          </View>
          {problem ? <T color="down">{problem}</T> : null}
          <T variant="small" color="textMuted">
            {/* 存在服务器上的时区和这台设备不一样（出差、换手机）时说出来；下次保存会改成这台设备的 */}
            {quiet.tz === tz
              ? `按 ${tz} 的时间算。`
              : `现在按 ${quiet.tz} 的时间算；这台设备在 ${tz}，改时间保存后会换成这里的。`}
            {start > end && !problem ? '结束时间是第二天。' : ''}
          </T>
        </>
      ) : null}
    </>
  );
}

const CONVENTIONS: { key: ColorConvention; label: string }[] = [
  { key: 'green-up', label: '绿涨红跌' },
  { key: 'red-up', label: '红涨绿跌' },
];

/** 显示偏好。只存在这台手机上。 */
function DisplayCard() {
  const theme = useTheme();
  const convention = useColorConvention();
  return (
    <Card>
      <SectionTitle>显示</SectionTitle>
      <View style={styles.displayRow}>
        <T>涨跌颜色</T>
        <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]}>
          {CONVENTIONS.map((c) => {
            const on = c.key === convention;
            return (
              <Pressable
                key={c.key}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`涨跌颜色：${c.label}`}
                onPress={() => setColorConvention(c.key)}
                hitSlop={4}
                style={[styles.segmentItem, on && { backgroundColor: theme.background }]}>
                <T variant="small" color={on ? 'text' : 'textMuted'}>
                  {c.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>
      <T variant="small" color="textMuted">
        现在是{' '}
        <T variant="small" color="rise">
          +1.23%
        </T>
        {' / '}
        <T variant="small" color="fall">
          −1.23%
        </T>
        。只改涨跌幅的颜色；状态标签、报错和危险按钮的红色不变。只存在这台手机上。
      </T>
    </Card>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.line}>
      <T color="textSecondary" numberOfLines={1}>
        {label}
      </T>
      <T style={styles.value} numberOfLines={2}>
        {value}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.three },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  value: { flex: 1, textAlign: 'right' },
  link: { paddingTop: Spacing.one },
  actions: { flexDirection: 'row', gap: Spacing.four },
  form: { gap: Spacing.two },
  methodRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  methodLine: { flex: 1 },
  textInput: {
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  switchText: { flex: 1, gap: 2 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandLogo: { width: 44, height: 44 },
  timeSave: { flex: 1, alignItems: 'flex-end' },
  signOut: { marginTop: Spacing.two },
  displayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three },
  segment: { flexDirection: 'row', borderRadius: 999, padding: 2 },
  segmentItem: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
});
