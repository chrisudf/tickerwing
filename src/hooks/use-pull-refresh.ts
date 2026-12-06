import { useState } from 'react';

/**
 * 下拉刷新的转圈只跟着「用户自己拉的那一次」走，不跟着查询的 isRefetching。
 *
 * 后台的重新取数（数据过期、切回 app、别处让它失效）也会让 isRefetching 变真。页面刚挂上、
 * 或者不在眼前的时候把 iOS 的转圈点亮，它会停在页面顶上不走，把内容顶下去一截。
 * 后台取数本来也不该冒出一个下拉的转圈。
 */
export function usePullRefresh(...refetch: (() => Promise<unknown>)[]) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    void Promise.allSettled(refetch.map((f) => f())).then(() => setRefreshing(false));
  };
  return { refreshing, onRefresh };
}
