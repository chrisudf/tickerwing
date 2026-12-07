/**
 * 涨跌颜色的习惯：绿涨红跌（默认，美股的习惯）还是红涨绿跌（A 股、港股的习惯）。
 * 只是这台手机上的显示偏好，存在本机，不上服务器。
 *
 * 做成一个模块级的小仓库而不是 Context：useTheme 到处在用，不想为了一个开关
 * 让每个用到它的测试都包一层 Provider。
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { ColorConvention } from '@/constants/theme';

const KEY = 'color-convention';

let current: ColorConvention = 'green-up';
let loaded = false;
/** 用户在这次启动里动手选过：本机那份读得再晚也不能盖掉 */
let chosen = false;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

/** 第一次有人订阅时读一次本机存的。读到之前先按默认画，读到了再换（一般在第一屏出来之前） */
function load() {
  if (loaded) return;
  loaded = true;
  AsyncStorage.getItem(KEY)
    .then((v) => {
      if (!chosen && v === 'red-up' && current !== v) {
        current = v;
        emit();
      }
    })
    .catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  load();
  return () => {
    listeners.delete(listener);
  };
}

const get = () => current;

export function useColorConvention(): ColorConvention {
  return useSyncExternalStore(subscribe, get, get);
}

export function setColorConvention(next: ColorConvention) {
  // 用户已经动手选了：不管本机那份读没读完，都以这次选的为准
  loaded = true;
  chosen = true;
  if (next !== current) {
    current = next;
    emit();
  }
  AsyncStorage.setItem(KEY, next).catch(() => {});
}
