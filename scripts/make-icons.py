"""从 TickerWing 的蜂鸟图生成 app 的图标和启动画面。换了图就重新跑一遍，所有尺寸一起更新。

    ~/Desktop/watchlist-mobile-backend/venv/bin/python scripts/make-icons.py

需要 Pillow 和 numpy（上面那个环境里有）。

原图是 assets/brand/tickerwing.png：透明底的蜂鸟，眼睛是不透明的白色。这里不改图本身，
只做裁边、缩放、摆位置、配底色：

  assets/images/icon.png                通用图标，1024，白底，不透明（iOS 不许有透明）
  assets/expo.icon/                     iOS 26 的分层图标（Icon Composer 格式）：白底 + 一层蜂鸟
  assets/images/android-icon-*.png      安卓自适应图标：前景（缩在中间的安全区里）、白色背景、单色版
  assets/images/favicon.png             网页标签上的小图标
  assets/images/splash-icon.png         启动画面中间的蜂鸟（透明底；浅色配白底、深色配黑底，同一张）
  assets/images/logo.png                app 里面用的小图（登录页、设置里的「关于」），透明底
"""
import json
import pathlib
import shutil

import numpy as np
from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / "assets" / "brand" / "tickerwing.png"
IMAGES = ROOT / "assets" / "images"
IOS_ICON = ROOT / "assets" / "expo.icon"

WHITE = (255, 255, 255)

# 蜂鸟占画布边长的比例（按它较长的那一边算）
FIT_ICON = 0.78        # 图标：四周留白，圆角裁掉以后翅尖和尾巴不贴边
FIT_ANDROID = 0.44     # 安卓前景：系统只保证中间约 2/3 的圆看得见，翅尖要离圆边远一点
FIT_FAVICON = 0.76
FIT_SPLASH = 0.92


def load_bird() -> Image.Image:
    """原图裁掉四周的透明边。"""
    im = Image.open(SOURCE).convert("RGBA")
    alpha = np.asarray(im.getchannel("A"))
    ys, xs = np.where(alpha > 8)
    return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def place(bird: Image.Image, size: int, fit: float) -> Image.Image:
    """透明画布正中放一只蜂鸟，较长的一边占画布的 fit。"""
    k = size * fit / max(bird.size)
    scaled = bird.resize((round(bird.width * k), round(bird.height * k)), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(scaled, ((size - scaled.width) // 2, (size - scaled.height) // 2))
    return canvas


def on_white(bird: Image.Image, size: int, fit: float, radius: float = 0.0) -> Image.Image:
    """白底方块上的蜂鸟。radius 是圆角占边长的比例（网页图标要圆角，别的由系统裁）。"""
    tile = Image.new("RGBA", (size, size), WHITE + (255,))
    tile.alpha_composite(place(bird, size, fit))
    if radius:
        n = size * 4
        mask = Image.new("L", (n, n), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, n - 1, n - 1], radius=n * radius, fill=255)
        tile.putalpha(mask.resize((size, size), Image.LANCZOS))
    return tile


def silhouette(bird: Image.Image, size: int, fit: float) -> Image.Image:
    """单色版（Android 13 的主题图标）：系统只看透明度，自己上色。
    眼睛在原图里是不透明的白色，照搬的话会被涂实；这里把白色的地方挖空，眼睛才留得住。"""
    placed = np.asarray(place(bird, size, fit)).astype(float)
    whiteness = np.clip((placed[..., :3].min(axis=2) - 200) / 55, 0, 1)
    alpha = placed[..., 3] * (1 - whiteness)
    out = np.zeros_like(placed)
    out[..., :3] = 255
    out[..., 3] = alpha
    return Image.fromarray(out.astype(np.uint8), "RGBA")


def main():
    bird = load_bird()
    IMAGES.mkdir(parents=True, exist_ok=True)
    for stale in ("splash-icon-dark.png",):          # 上一版设计留下的文件
        (IMAGES / stale).unlink(missing_ok=True)

    on_white(bird, 1024, FIT_ICON).convert("RGB").save(IMAGES / "icon.png")

    place(bird, 1024, FIT_ANDROID).save(IMAGES / "android-icon-foreground.png")
    Image.new("RGB", (1024, 1024), WHITE).save(IMAGES / "android-icon-background.png")
    silhouette(bird, 1024, FIT_ANDROID).save(IMAGES / "android-icon-monochrome.png")

    on_white(bird, 256, FIT_FAVICON, radius=0.22).save(IMAGES / "favicon.png")

    place(bird, 512, FIT_SPLASH).save(IMAGES / "splash-icon.png")
    place(bird, 256, 0.98).save(IMAGES / "logo.png")

    # iOS 的分层图标：整个目录重写
    if IOS_ICON.exists():
        shutil.rmtree(IOS_ICON)
    (IOS_ICON / "Assets").mkdir(parents=True)
    place(bird, 1024, FIT_ICON).save(IOS_ICON / "Assets" / "bird.png")
    (IOS_ICON / "icon.json").write_text(json.dumps({
        "fill": {"solid": "extended-srgb:1.00000,1.00000,1.00000,1.00000"},
        "groups": [{
            "layers": [{"image-name": "bird.png", "name": "bird"}],
            "shadow": {"kind": "neutral", "opacity": 0.5},
            "translucency": {"enabled": False, "value": 0.5},
        }],
        "supported-platforms": {"circles": ["watchOS"], "squares": "shared"},
    }, indent=2) + "\n", encoding="utf-8")

    for f in sorted(IMAGES.glob("*.png")):
        with Image.open(f) as im:
            print(f"{f.relative_to(ROOT)}  {im.size[0]}x{im.size[1]} {im.mode}")
    print(f"{IOS_ICON.relative_to(ROOT)}/  icon.json + Assets/bird.png")


main()
