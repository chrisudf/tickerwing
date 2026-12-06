/**
 * 密码框：右边带「显示 / 隐藏」。手机上打错一个字看不出来，两次输入不一致、登录不上都得从头再来。
 * 要放在 KeyboardAvoid 里（用的是 KeyboardTextInput）。
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View, type TextInputProps } from 'react-native';

import { KeyboardTextInput } from '@/components/keyboard';
import { T } from '@/components/ui';

export function PasswordInput({ style, ...props }: Omit<TextInputProps, 'secureTextEntry'>) {
  const [shown, setShown] = useState(false);
  return (
    <View style={styles.wrap}>
      <KeyboardTextInput
        autoCapitalize="none"
        autoCorrect={false}
        {...props}
        style={[style, styles.input]}
        secureTextEntry={!shown}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={shown ? '隐藏密码' : '显示密码'}
        onPress={() => setShown(!shown)}
        hitSlop={10}
        style={styles.toggle}>
        <T variant="small" color="accent">
          {shown ? '隐藏' : '显示'}
        </T>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { justifyContent: 'center' },
  // 右边给按钮留位置，长密码不会钻到「显示」两个字下面
  input: { paddingRight: 56 },
  toggle: { position: 'absolute', right: 14 },
});
