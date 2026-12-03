import { Image } from 'expo-image';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, T } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';

type Mode = 'password' | 'register' | 'token';

const MODES: { key: Mode; label: string; submit: string; hint: string }[] = [
  { key: 'password', label: '密码登录', submit: '登录', hint: '用注册时设的用户名和密码。' },
  { key: 'register', label: '注册', submit: '注册并登录', hint: '需要一个邀请码，找服务器的管理员要。' },
  { key: 'token', label: '用 token', submit: '登录', hint: 'token 在服务器上用命令行发，自己用最省事。' },
];

export default function LoginScreen() {
  const theme = useTheme();
  const { signInWithPassword, register, signInWithToken } = useSession();
  const [mode, setMode] = useState<Mode>('password');
  const [serverUrl, setServerUrl] = useState(process.env.EXPO_PUBLIC_API_URL ?? '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [invite, setInvite] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = MODES.find((m) => m.key === mode)!;

  const submit = async () => {
    setError(null);
    if (mode === 'register' && password !== confirm) {
      setError('两次输入的密码不一样');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'password') await signInWithPassword(serverUrl, username, password);
      else if (mode === 'register') await register(serverUrl, invite, username, password);
      else await signInWithToken(serverUrl, token);
      // 成功后根布局的守卫会自动切到主界面
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '登录失败');
      setBusy(false);
    }
  };

  const input = [styles.input, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }];
  const field = (
    label: string,
    value: string,
    onChange: (v: string) => void,
    extra: Partial<React.ComponentProps<typeof TextInput>> = {},
  ) => (
    <View style={styles.field}>
      <T variant="small" color="textSecondary">
        {label}
      </T>
      <TextInput
        style={input}
        value={value}
        onChangeText={onChange}
        placeholderTextColor={theme.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={label}
        {...extra}
      />
    </View>
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <Image source={require('@/assets/images/logo.png')} style={styles.brandLogo} contentFit="contain" />
            <T variant="heading" style={styles.brandName}>
              TickerWing
            </T>
          </View>
          <T variant="display">{mode === 'register' ? '注册' : '登录'}</T>

          <View style={[styles.toggle, { backgroundColor: theme.backgroundElement }]}>
            {MODES.map((m) => {
              const selected = m.key === mode;
              return (
                <Pressable
                  key={m.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={m.label}
                  onPress={() => {
                    setMode(m.key);
                    setError(null);
                  }}
                  style={[styles.toggleItem, selected ? { backgroundColor: theme.card } : null]}>
                  <T variant="small" color={selected ? 'text' : 'textSecondary'}>
                    {m.label}
                  </T>
                </Pressable>
              );
            })}
          </View>
          <T color="textSecondary">{current.hint}</T>

          {field('服务器地址', serverUrl, setServerUrl, { placeholder: 'https://example.com', keyboardType: 'url' })}

          {mode === 'register'
            ? field('邀请码', invite, setInvite, { placeholder: '管理员给的那一串' })
            : null}
          {mode !== 'token'
            ? field('用户名', username, setUsername, {
                placeholder: mode === 'register' ? '3–32 位，字母、数字和 . _ -' : undefined,
                autoComplete: 'username',
                textContentType: 'username',
              })
            : null}
          {mode !== 'token'
            ? field('密码', password, setPassword, {
                placeholder: mode === 'register' ? '至少 8 位' : undefined,
                secureTextEntry: true,
                autoComplete: mode === 'register' ? 'new-password' : 'current-password',
                textContentType: mode === 'register' ? 'newPassword' : 'password',
                onSubmitEditing: mode === 'password' ? submit : undefined,
              })
            : null}
          {mode === 'register'
            ? field('再输一次密码', confirm, setConfirm, {
                secureTextEntry: true,
                autoComplete: 'new-password',
                textContentType: 'newPassword',
                onSubmitEditing: submit,
              })
            : null}
          {mode === 'token'
            ? field('Token', token, setToken, {
                placeholder: '粘贴 token',
                secureTextEntry: true,
                onSubmitEditing: submit,
              })
            : null}

          {error ? <T color="down">{error}</T> : null}
          <Button title={current.submit} onPress={submit} busy={busy} />
          {mode === 'register' ? (
            <T variant="small" color="textMuted">
              没有找回密码：忘了只能请管理员重设。
            </T>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: Spacing.two },
  brandLogo: { width: 40, height: 40 },
  brandName: { fontSize: 20, letterSpacing: -0.3 },
  flex: { flex: 1 },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  toggle: { flexDirection: 'row', alignSelf: 'flex-start', borderRadius: Radius.pill, padding: 3 },
  toggleItem: { paddingVertical: 6, paddingHorizontal: Spacing.three, borderRadius: Radius.pill },
  field: { gap: Spacing.one },
  input: {
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
});
