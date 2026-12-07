import { Linking, Pressable } from 'react-native';

import { T } from '@/components/ui';
import { privacyUrl } from '@/lib/legal';

/** 「隐私政策」文字链接：在系统浏览器里打开服务器上的那一页。服务器地址还没填好时不显示 */
export function PrivacyLink({ serverUrl }: { serverUrl: string | null | undefined }) {
  const url = privacyUrl(serverUrl);
  if (!url) return null;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="隐私政策"
      onPress={() => void Linking.openURL(url).catch(() => {})}
      hitSlop={6}
      style={{ alignSelf: 'flex-start' }}>
      <T variant="small" color="accent">
        隐私政策
      </T>
    </Pressable>
  );
}
