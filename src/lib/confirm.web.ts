/** 网页版的确认框：浏览器自带的 confirm。网页版只用来调界面，不讲究样子。 */
import type { ConfirmOptions } from './confirm';

export type { ConfirmOptions };

export function confirm(options: ConfirmOptions): Promise<boolean> {
  const text = options.message ? `${options.title}\n\n${options.message}` : options.title;
  return Promise.resolve(globalThis.confirm ? globalThis.confirm(text) : true);
}
