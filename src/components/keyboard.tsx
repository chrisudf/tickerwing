/**
 * 安卓：给键盘让位。
 *
 * 安卓 15 起 app 一律「铺满全屏」（edge-to-edge），弹出键盘时系统不再把窗口缩短，
 * 键盘直接盖在页面上：登录页的密码框、设置页的输入框都会被挡住。现在的 Expo Go 在安卓 15
 * 上窗口也不缩短，同样会挡（只是坐标原点不同，见 keyboardTopInWindow）。
 *
 * 做法：键盘弹出时量一下这一层在窗口里的位置，被键盘盖住多少，底部就垫多少，
 * 里面的滚动区跟着变矮；再把正在输入的框滚到键盘上面。键盘收起就撤掉。
 * 用量出来的位置算，不靠 keyboardVerticalOffset：外面有导航栏、tab 栏时都对。
 *
 * iOS 和网页版原样渲染、不多包一层：iOS 的 tab 页靠「页面里第一个滚动视图」自动让出
 * 刘海和 tab 栏（见 screen.tsx），多包一层可能让它找不到。iOS 上让滚动区自己处理键盘：
 * 给 ScrollView 加 automaticallyAdjustKeyboardInsets。
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  StatusBar,
  StyleSheet,
  TextInput,
  View,
  type HostInstance,
  type KeyboardEvent,
  type ScrollViewInstance,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

/** 输入框下沿和键盘之间至少留这么多 */
const GAP = 16;

/**
 * 键盘上沿换成 measureInWindow 用的坐标。键盘事件给的是屏幕坐标；measureInWindow 的原点是
 * 窗口可见区的左上角。铺满全屏的包（安卓 15 自己打的包）窗口和屏幕一样高，原点就是屏幕顶；
 * 窗口比屏幕矮（Expo Go、老系统：系统栏不算在窗口里）时原点在状态栏下面，要减掉状态栏。
 * 不减的话少算一个状态栏的高度，一打开就聚焦的框会停在键盘底下。
 */
export function keyboardTopInWindow(
  screenY: number,
  screen: { height: number },
  window: { height: number },
  statusBar: number | null | undefined,
): number {
  return window.height < screen.height - 1 ? screenY - (statusBar ?? 0) : screenY;
}

/** 被键盘盖住的高度：这一层的下沿减去键盘的上沿（坐标都按整个窗口算） */
export function keyboardOverlap(view: { y: number; height: number }, keyboardTop: number): number {
  return Math.max(0, Math.round(view.y + view.height - keyboardTop));
}

/**
 * 正在输入的框要往上多滚多少才露出来（不用滚就是 0）。
 * input 是输入框在窗口里的位置；visibleBottom 是垫高以后这一层可见部分的下沿。
 */
export function scrollNeeded(input: { y: number; height: number }, visibleBottom: number): number {
  return Math.max(0, Math.ceil(input.y + input.height + GAP - visibleBottom));
}

/** 把正在输入的框滚进可见区。滚动区要紧贴在这一层的顶上（top = 这一层在窗口里的 y）。 */
function revealFocused(scroll: ScrollViewInstance, top: number, visibleBottom: number) {
  const input = TextInput.State.currentlyFocusedInput();
  const content = scroll.getInnerViewRef();
  if (!input || !content) return;
  content.measureInWindow((_cx, contentY) => {
    input.measureInWindow((_ix, inputY, _iw, inputH) => {
      const delta = scrollNeeded({ y: inputY, height: inputH }, visibleBottom);
      // 现在滚到的位置 = 滚动区顶 - 内容顶
      if (delta > 0) scroll.scrollTo({ y: top - contentY + delta, animated: true });
    });
  });
}

/** 键盘开着时换了输入框：把新的那个也滚出来（键盘不会再发 didShow） */
const RevealContext = createContext<() => void>(() => {});

/**
 * KeyboardAvoid 里的输入框用这个代替 TextInput：键盘已经开着、点了另一个框时，
 * 也把它滚到键盘上面（这时键盘不会再发 didShow）。
 */
export function KeyboardTextInput({ onFocus, ...props }: TextInputProps) {
  const reveal = useContext(RevealContext);
  return (
    <TextInput
      {...props}
      onFocus={(e) => {
        onFocus?.(e);
        reveal();
      }}
    />
  );
}

export function KeyboardAvoid({
  children,
  style,
  scrollRef,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** 里面的滚动区（要铺满这一层）：给了就会把正在输入的框滚到键盘上面 */
  scrollRef?: RefObject<ScrollViewInstance | null>;
}) {
  const ref = useRef<HostInstance>(null);
  const [inset, setInset] = useState(0);
  /** 键盘上沿（窗口坐标）；键盘收着是 null */
  const keyboardTop = useRef<number | null>(null);

  /** 量一下这一层，算该垫多少，下一帧（垫高生效后）把正在输入的框滚出来 */
  const update = useCallback(() => {
    const top = keyboardTop.current;
    if (top == null) return;
    ref.current?.measureInWindow((_x, y, _w, height) => {
      const overlap = keyboardOverlap({ y, height }, top);
      setInset(overlap);
      const scroll = scrollRef?.current;
      if (scroll && overlap > 0)
        requestAnimationFrame(() => revealFocused(scroll, y, y + height - overlap));
    });
  }, [scrollRef]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    // 安卓只有 did；换了键盘（数字键盘、中文输入法）高度变了会再发一次 didShow
    const subs = [
      Keyboard.addListener('keyboardDidShow', (e: KeyboardEvent) => {
        keyboardTop.current = keyboardTopInWindow(
          e.endCoordinates.screenY,
          Dimensions.get('screen'),
          Dimensions.get('window'),
          StatusBar.currentHeight,
        );
        update();
      }),
      Keyboard.addListener('keyboardDidHide', () => {
        keyboardTop.current = null;
        setInset(0);
      }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [update]);

  if (Platform.OS !== 'android') return children;
  return (
    <RevealContext.Provider value={update}>
      <View ref={ref} style={[styles.flex, style, { paddingBottom: inset }]}>
        {children}
      </View>
    </RevealContext.Provider>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
