import { useEffect, useState } from 'react';

/** 值停下来 ms 毫秒以后才跟上：边打字边搜时用，不是每按一个键都发请求 */
export function useDebounced<T>(value: T, ms = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
