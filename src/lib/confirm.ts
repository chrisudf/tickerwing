/**
 * 「确定要这么做吗？」：退出登录、恢复默认、放弃没保存的改动这类一点就没法撤回的操作，先问一句。
 * 手机上用系统的对话框；网页版见 confirm.web.ts（react-native-web 的 Alert 什么都不做）。
 */
import { Alert } from 'react-native';

export type ConfirmOptions = {
  title: string;
  message?: string;
  /** 确认按钮上的字，默认「确定」 */
  confirm?: string;
  /** 取消按钮上的字，默认「取消」 */
  cancel?: string;
  /** 确认按钮标成红的（删除、放弃改动） */
  destructive?: boolean;
};

/** 用户点了确认返回 true；点取消、点对话框外面（安卓）返回 false。 */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      options.title,
      options.message,
      [
        { text: options.cancel ?? '取消', style: 'cancel', onPress: () => resolve(false) },
        {
          text: options.confirm ?? '确定',
          style: options.destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
