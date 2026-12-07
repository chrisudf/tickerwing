import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { EarningsAdminCard } from '@/components/earnings-admin';
import { KeyboardAvoid, KeyboardTextInput } from '@/components/keyboard';
import { PasswordInput } from '@/components/password-input';
import { Button, Card, Divider, Placeholder, SectionTitle, T } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTheme } from '@/hooks/use-theme';
import {
  adminErrorLine,
  ago,
  canSwitchPermanence,
  groupCode,
  inviteMessage,
  inviteState,
  needsReauth,
  resetMessage,
  serverSupportsPermanent,
  type ReauthStep,
} from '@/lib/admin';
import type { AdminInvite, AdminUser, ResetCode, User } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { GoogleCancelled, googleAvailable, googleIdToken } from '@/lib/google';
import {
  REAUTH_KEY,
  useAdminEarnings,
  useAdminInvites,
  useAdminUsers,
  useAuthConfig,
  useCreateInvite,
  useDeleteUser,
  useDisableUser,
  useMe,
  useReauth,
  useResetCode,
  useRevokeInvite,
  useSetInvitePermanent,
  useSignOutUser,
} from '@/lib/queries';
import { pinnedServer } from '@/lib/server';
import { useSession } from '@/lib/session';

const now = () => Date.now() / 1000;

/** 确认身份走到哪一步。各行下面那句话跟着它变，见 adminErrorLine */
const ReauthContext = createContext<ReauthStep>(null);

function ActionError({ error }: { error: unknown }) {
  const line = adminErrorLine(error, useContext(ReauthContext));
  if (!line) return null;
  return <T color={line.tone === 'error' ? 'down' : 'textSecondary'}>{line.text}</T>;
}

/**
 * 管理员页：发邀请码、给忘了密码的人生成重置码、让丢了手机的人退出登录、停用和删除用户。
 * 只有 owner 进得来。
 *
 * 会改东西的操作，服务器要求当前这个登录 10 分钟内确认过是本人（刚登录的算确认过）。
 * 没确认过就回 403 + reauth_required：这一页顶上冒出一张确认身份的卡片，确认完再点一次
 * 刚才的操作。老服务器不设这道关，卡片永远不会出现。
 */
export default function AdminScreen() {
  const theme = useTheme();
  const me = useMe();
  const invites = useAdminInvites();
  const users = useAdminUsers();
  const earnings = useAdminEarnings();
  const pull = usePullRefresh(invites.refetch, users.refetch, earnings.refetch);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const qc = useQueryClient();
  const [reauth, setReauth] = useState<ReauthStep>(null);

  // 这一页上任何一个改动被服务器以「要先确认身份」拒绝，都在这里接住
  useEffect(
    () =>
      qc.getMutationCache().subscribe((event) => {
        if (event.type !== 'updated') return;
        // 确认身份那一下自己也是一次改动，不算「再点的那一次」
        if (event.mutation.options.mutationKey?.[0] === REAUTH_KEY[0]) return;
        const { status, error } = event.mutation.state;
        // 确认完以后再点的那一次成功了：「再点一次」那句话撤掉
        if (status === 'success') setReauth((cur) => (cur === 'done' ? null : cur));
        if (status !== 'error' || !needsReauth(error)) return;
        setReauth('needed');
        scrollRef.current?.scrollTo({ y: 0, animated: true });
      }),
    [qc],
  );

  if (me.isPending) return <Placeholder loading />;
  if (!me.data?.user.is_owner) return <Placeholder message="只有管理员能用这一页" />;
  return (
    <ReauthContext value={reauth}>
      <KeyboardAvoid scrollRef={scrollRef}>
        <ScrollView
          ref={scrollRef}
          automaticallyAdjustKeyboardInsets
          style={{ backgroundColor: theme.background }}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={
            <RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} />
          }>
          {reauth === 'needed' ? (
            <ReauthCard user={me.data.user} onDone={() => setReauth('done')} />
          ) : reauth === 'done' ? (
            <Card>
              <T color="textSecondary">确认好了。再点一次刚才的操作。</T>
            </Card>
          ) : null}
          <InvitesCard />
          <UsersCard />
          <EarningsAdminCard />
        </ScrollView>
      </KeyboardAvoid>
    </ReauthContext>
  );
}

/** 确认一次是本人：有密码的输密码，没密码、绑了 Google 的重新点一次 Google */
function ReauthCard({ user, onDone }: { user: User; onDone: () => void }) {
  const theme = useTheme();
  const config = useAuthConfig();
  const reauth = useReauth();
  const [password, setPassword] = useState('');
  const [googleError, setGoogleError] = useState<string | null>(null);
  const webClientId = config.data?.google_client_id;
  const viaGoogle = !user.has_password && !!user.google;
  const googleOK = !!webClientId && googleAvailable();

  const withGoogle = async () => {
    setGoogleError(null);
    try {
      reauth.mutate({ id_token: await googleIdToken(webClientId!) }, { onSuccess: onDone });
    } catch (e) {
      if (!(e instanceof GoogleCancelled))
        setGoogleError(e instanceof Error ? e.message : 'Google 确认失败');
    }
  };

  return (
    <Card>
      <SectionTitle>先确认是你本人</SectionTitle>
      <T variant="small" color="textMuted">
        发邀请码、生成重置码、让人退出、停用和删除用户之前要确认一次，确认后 10 分钟内不用再输。
      </T>
      {user.has_password ? (
        <>
          <PasswordInput
            style={[
              styles.input,
              { color: theme.text, backgroundColor: theme.background, borderColor: theme.border },
            ]}
            value={password}
            onChangeText={setPassword}
            placeholder="你的密码"
            placeholderTextColor={theme.textMuted}
            autoComplete="current-password"
            textContentType="password"
            accessibilityLabel="密码"
          />
          <Button
            title="确认"
            busy={reauth.isPending}
            disabled={!password}
            onPress={() => reauth.mutate({ password }, { onSuccess: onDone })}
          />
        </>
      ) : viaGoogle && googleOK ? (
        <Button title="用 Google 确认" busy={reauth.isPending} onPress={() => void withGoogle()} />
      ) : (
        <T color="textSecondary">
          {viaGoogle
            ? '这个版本的 app 用不了 Google 确认：退出再重新登录一次，10 分钟内可以用这一页。'
            : '退出再重新登录一次，10 分钟内可以用这一页。'}
        </T>
      )}
      {reauth.error ? <T color="down">{reauth.error.message}</T> : null}
      {googleError ? <T color="down">{googleError}</T> : null}
    </Card>
  );
}

/** 生成之后只显示这一次的码：大字、可长按复制、一个分享按钮 */
function OneTimeCode({ code, message, hint }: { code: string; message: string; hint: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.codeBox, { backgroundColor: theme.backgroundElement }]}>
      <T variant="heading" selectable style={styles.code} accessibilityLabel={`码 ${code}`}>
        {code}
      </T>
      <T variant="small" color="textSecondary">
        {hint}
      </T>
      <Button title="分享给对方" kind="secondary" onPress={() => void Share.share({ message })} />
    </View>
  );
}

function InvitesCard() {
  const theme = useTheme();
  const { session } = useSession();
  const invites = useAdminInvites();
  const create = useCreateInvite();
  const revoke = useRevokeInvite();
  const setPermanent = useSetInvitePermanent();
  const [note, setNote] = useState('');
  const [permanent, setPermanentNew] = useState(false);
  const [fresh, setFresh] = useState<AdminInvite | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const days = invites.data?.days ?? 30;
  const supportsPermanent = serverSupportsPermanent(invites.data?.invites);
  // 刚生成的码是不是要的永久：老服务器会忽略 permanent，回来的是按天过期的码
  const [askedPermanent, setAskedPermanent] = useState(false);

  return (
    <Card>
      <SectionTitle>邀请码</SectionTitle>
      <T variant="small" color="textMuted">
        一个码只能注册一个账号，默认 {days} 天内有效；打开「永久有效」就不会过期。备注只有你看得到，写给谁的就行。
      </T>
      <KeyboardTextInput
        style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
        value={note}
        onChangeText={setNote}
        placeholder="备注（可不填），比如：给妈妈"
        placeholderTextColor={theme.textMuted}
        maxLength={60}
        accessibilityLabel="邀请码备注"
      />
      {supportsPermanent ? (
        <View style={styles.row}>
          <View style={styles.rowText}>
            <T>永久有效</T>
            <T variant="small" color="textMuted">
              不过期，但仍然只能注册一个账号
            </T>
          </View>
          <Switch
            accessibilityLabel="永久有效"
            value={permanent}
            onValueChange={setPermanentNew}
            trackColor={{ true: theme.accent, false: theme.backgroundSelected }}
          />
        </View>
      ) : null}
      <ActionError error={create.error} />
      <Button
        title="生成邀请码"
        busy={create.isPending}
        onPress={() =>
          create.mutate(
            { note, permanent: supportsPermanent && permanent },
            {
              onSuccess: (inv) => {
                setFresh(inv);
                setAskedPermanent(supportsPermanent && permanent);
                setNote('');
                setPermanentNew(false);
              },
            },
          )
        }
      />
      {fresh?.code && askedPermanent && !fresh.permanent ? (
        <T color="down">服务器还不支持永久码，这个码是 {days} 天内有效的。</T>
      ) : null}
      {fresh?.code ? (
        <OneTimeCode
          code={fresh.code}
          message={inviteMessage(
            fresh.code,
            pinnedServer() ? null : (session?.serverUrl ?? ''),
            days,
            !!fresh.permanent,
          )}
          hint="只显示这一次，离开这页就看不到了。分享出去，或长按复制。"
        />
      ) : null}

      {invites.error ? <T color="down">{invites.error.message}</T> : null}
      <ActionError error={setPermanent.error} />
      {invites.data?.invites.map((inv) => {
        const st = inviteState(inv, now());
        return (
          <View key={inv.id}>
            <Divider />
            <View style={styles.row}>
              <View style={styles.rowText}>
                <T numberOfLines={1}>{inv.note || '（没写备注）'}</T>
                <T variant="small" color={st.open ? 'textSecondary' : 'textMuted'}>
                  {st.label}
                </T>
              </View>
              {canSwitchPermanence(inv) && confirming !== inv.id ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={inv.permanent ? `邀请码 ${inv.note} 改成 ${days} 天` : `邀请码 ${inv.note} 改成永久`}
                  hitSlop={8}
                  disabled={setPermanent.isPending}
                  onPress={() => setPermanent.mutate({ id: inv.id, permanent: !inv.permanent })}>
                  <T color="accent">{inv.permanent ? `改成 ${days} 天` : '改成永久'}</T>
                </Pressable>
              ) : null}
              {st.open && confirming !== inv.id ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`作废邀请码 ${inv.note}`}
                  hitSlop={8}
                  onPress={() => setConfirming(inv.id)}>
                  <T color="down">作废</T>
                </Pressable>
              ) : null}
              {confirming === inv.id ? (
                <View style={styles.confirm}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="确认作废"
                    hitSlop={8}
                    onPress={() => {
                      revoke.mutate(inv.id, { onSettled: () => setConfirming(null) });
                      if (fresh?.id === inv.id) setFresh(null);
                    }}>
                    <T color="down">确认作废</T>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="取消" hitSlop={8} onPress={() => setConfirming(null)}>
                    <T color="textSecondary">取消</T>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
      <ActionError error={revoke.error} />
    </Card>
  );
}

function UsersCard() {
  const users = useAdminUsers();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <Card>
      <SectionTitle>用户</SectionTitle>
      {users.isPending ? <T color="textSecondary">…</T> : null}
      {users.error ? <T color="down">{users.error.message}</T> : null}
      {users.data?.users.map((u, i) => (
        <View key={u.id}>
          {i > 0 ? <Divider /> : null}
          <UserRow user={u} expanded={open === u.id} onToggle={() => setOpen(open === u.id ? null : u.id)} />
        </View>
      ))}
      {users.data ? (
        <T variant="small" color="textMuted">
          {users.data.token_idle_days > 0
            ? `一台设备 ${users.data.token_idle_days} 天没打开过 app 就自动退出登录，要重新输密码。`
            : '登录不会因为久不使用而失效。'}
          忘了密码的人：点他的名字，生成一个重置码发给他。手机丢了：让他所有设备退出登录。
          不想让某个人再用：停用（数据留着，可以恢复）或删除账号。
        </T>
      ) : null}
    </Card>
  );
}

function UserRow({ user, expanded, onToggle }: { user: AdminUser; expanded: boolean; onToggle: () => void }) {
  const resetCode = useResetCode();
  const signOut = useSignOutUser();
  const disable = useDisableUser();
  const remove = useDeleteUser();
  const [code, setCode] = useState<ResetCode | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const tags = [user.me ? '你' : null, user.is_owner ? '管理员' : null, user.disabled ? '已停用' : null]
    .filter(Boolean)
    .join(' · ');
  const sub = user.disabled
    ? `已停用，登录不了 · 最近活跃 ${ago(user.last_seen, now())}`
    : `最近活跃 ${ago(user.last_seen, now())} · ${user.sessions} 台设备登录着`;
  // 停用和删除：老服务器没有（不回 disabled 字段）；别的管理员动不了（服务器也会拒）
  const canManage = user.disabled !== undefined && !user.is_owner;

  const toggleDisabled = async () => {
    setDone(null);
    const disabling = !user.disabled;
    const ok = await confirm(
      disabling
        ? {
            title: `停用 ${user.name}？`,
            message: '他的所有设备马上退出，之后用密码、Google、重置码都登录不了。名单和设置留着，恢复后接着用。',
            confirm: '停用',
            destructive: true,
          }
        : { title: `恢复 ${user.name}？`, message: '恢复后他可以重新登录。', confirm: '恢复' },
    );
    if (!ok) return;
    disable.mutate(
      { uid: user.id, disabled: disabling },
      { onSuccess: () => setDone(disabling ? `已停用 ${user.name}。` : `已恢复 ${user.name}。`) },
    );
  };
  const deleteUser = async () => {
    setDone(null);
    const ok = await confirm({
      title: `删除 ${user.name} 的账号？`,
      message: '他的名单、自己填的价值区、通知设置和登记的设备都会删掉，找不回来。只是不想让他再用，停用就够了。',
      confirm: '永久删除',
      destructive: true,
    });
    if (ok) remove.mutate(user.id);
  };

  return (
    <View style={styles.user}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`用户 ${user.name}`}
        accessibilityState={{ expanded }}
        disabled={user.me}
        onPress={onToggle}
        style={styles.rowText}>
        <T>
          {user.name}
          {tags ? <T color="textMuted"> {tags}</T> : null}
        </T>
        <T variant="small" color="textSecondary">
          {sub}
        </T>
      </Pressable>

      {expanded && !user.me ? (
        <View style={styles.form}>
          {!user.has_password ? (
            <T variant="small" color="textMuted">
              这个账号是命令行建的，没设过密码；用重置码可以给它设一个。
            </T>
          ) : null}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`给 ${user.name} 生成重置码`}
              hitSlop={8}
              // 停用的账号服务器不给生成重置码：先恢复
              disabled={resetCode.isPending || !!user.disabled}
              onPress={() => {
                setDone(null);
                resetCode.mutate(user.id, { onSuccess: setCode });
              }}>
              <T color={user.disabled ? 'textMuted' : 'accent'}>{code ? '重新生成重置码' : '生成重置码'}</T>
            </Pressable>
            {!confirmSignOut ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`让 ${user.name} 所有设备退出`}
                hitSlop={8}
                onPress={() => setConfirmSignOut(true)}>
                <T color="down">所有设备退出</T>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="确认退出"
                hitSlop={8}
                disabled={signOut.isPending}
                onPress={() =>
                  signOut.mutate(user.id, {
                    onSuccess: (r) => setDone(`已让 ${r.revoked} 台设备退出登录，推送也停了。`),
                    onSettled: () => setConfirmSignOut(false),
                  })
                }>
                <T color="down">确认退出？</T>
              </Pressable>
            )}
            {canManage ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={user.disabled ? `恢复 ${user.name}` : `停用 ${user.name}`}
                  hitSlop={8}
                  disabled={disable.isPending}
                  onPress={() => void toggleDisabled()}>
                  <T color={user.disabled ? 'accent' : 'down'}>{user.disabled ? '恢复' : '停用'}</T>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`删除 ${user.name} 的账号`}
                  hitSlop={8}
                  disabled={remove.isPending}
                  onPress={() => void deleteUser()}>
                  <T color="down">删除账号</T>
                </Pressable>
              </>
            ) : null}
          </View>
          <ActionError error={resetCode.error} />
          <ActionError error={signOut.error} />
          <ActionError error={disable.error} />
          <ActionError error={remove.error} />
          {done ? <T color="textSecondary">{done}</T> : null}
          {code ? (
            <OneTimeCode
              code={groupCode(code.code)}
              message={resetMessage(code.code, code.name, code.minutes)}
              hint={`${code.minutes} 分钟内有效，只能用一次。他在登录页点「忘记密码」，填用户名 ${code.name}、这个码和新密码。`}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: Spacing.three,
    padding: Spacing.three,
    paddingBottom: Spacing.five,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  input: {
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  codeBox: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.control },
  code: { fontSize: 24, letterSpacing: 2, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingTop: Spacing.two },
  rowText: { flex: 1, gap: 2 },
  confirm: { flexDirection: 'row', gap: Spacing.three },
  user: { gap: Spacing.two },
  form: { gap: Spacing.two },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.four, rowGap: Spacing.three },
});
