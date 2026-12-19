#!/usr/bin/env python3
"""Draw the Faritany logo: the capture pattern on squared paper.

Five blue dots on a square grid, A(0,0) B(1,0) C(0,1) D(2,1) E(1,2), around one
red dot at (1,1). The blue wall runs A-B-D-E-C-A, and C-B closes a second loop,
so the shaded area is the empty triangle ABC and the square BDEC around the red
dot. Both parts are hatched like pencil shading.

Writes apps/web/public/icon.svg, the Android launcher icons (PNG, every density),
the adaptive icon foreground (vector and PNG) and prints the inline home-screen
SVG. Needs Python 3 and Pillow:  python3 tools/make-icons.py
"""
import math
import os
import sys

from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
WEB = os.path.join(ROOT, 'apps', 'web')
RES = os.path.join(WEB, 'android', 'app', 'src', 'main', 'res')

PAPER = '#fdfcf6'
GRID = '#bccde3'
BLUE = '#1f47b5'
RED = '#c42a31'

# The pattern in grid units, A..E then the red dot.
BLUE_DOTS = [(0, 0), (1, 0), (0, 1), (2, 1), (1, 2)]
RED_DOT = (1, 1)
WALL = [(0, 0), (1, 0), (2, 1), (1, 2), (0, 1)]  # outer loop, convex
DIAG = [(0, 1), (1, 0)]

# Proportions, in grid squares.
DOT_R = 0.26
WALL_W = 0.18
HATCH_W = 0.075
HATCH_GAP = 0.25
HATCH_OPACITY = 0.55
WASH_OPACITY = 0.12


HATCH_SLOPE = 0.45


def hatch_segments(poly, gap):
    """Pen strokes rising gently to the right, a*x + y = c, clipped to a convex polygon."""
    a = HATCH_SLOPE
    gap *= math.hypot(a, 1)
    s = [a * x + y for x, y in poly]
    out = []
    c = min(s) + gap / 2
    while c < max(s):
        pts = []
        n = len(poly)
        for k in range(n):
            (x1, y1), (x2, y2) = poly[k], poly[(k + 1) % n]
            f1, f2 = a * x1 + y1 - c, a * x2 + y2 - c
            if f1 == f2:
                continue
            t = f1 / (f1 - f2)
            if 0 <= t <= 1:
                pts.append((x1 + t * (x2 - x1), y1 + t * (y2 - y1)))
        pts = sorted(set((round(x, 4), round(y, 4)) for x, y in pts))
        if len(pts) >= 2:
            out.append((pts[0], pts[-1]))
        c += gap
    return out


class Layout:
    """Grid units to output units: point (u, v) -> (ox + u*sq, oy + v*sq)."""

    def __init__(self, ox, oy, sq):
        self.ox, self.oy, self.sq = ox, oy, sq

    def p(self, u, v):
        return (self.ox + u * self.sq, self.oy + v * self.sq)


def f(x):
    return f'{x:.2f}'.rstrip('0').rstrip('.')


def svg_pattern(L, cls=False):
    """SVG elements for the pattern. cls: CSS classes for the themed inline logo."""
    hatch = ''.join(f'M{f(L.p(*a)[0])} {f(L.p(*a)[1])}L{f(L.p(*b)[0])} {f(L.p(*b)[1])}' for a, b in hatch_segments(WALL, HATCH_GAP))
    wall = ' '.join(f'{f(x)},{f(y)}' for x, y in (L.p(*q) for q in WALL))
    (x1, y1), (x2, y2) = L.p(*DIAG[0]), L.p(*DIAG[1])
    r = f(DOT_R * L.sq)
    dots = ''.join(f'<circle cx="{f(L.p(*q)[0])}" cy="{f(L.p(*q)[1])}" r="{r}"/>' for q in BLUE_DOTS)
    rx, ry = L.p(*RED_DOT)
    w, hw = f(WALL_W * L.sq), f(HATCH_W * L.sq)
    if cls:
        return (f'<polygon class="logo-wash" points="{wall}"/>'
                f'<path class="logo-hatch" d="{hatch}"/>'
                f'<polygon class="logo-wall" points="{wall}"/>'
                f'<path class="logo-wall" d="M{f(x1)} {f(y1)}L{f(x2)} {f(y2)}"/>'
                f'<g class="b">{dots}</g><circle class="r" cx="{f(rx)}" cy="{f(ry)}" r="{r}"/>')
    return (f'<polygon points="{wall}" fill="{BLUE}" fill-opacity="{WASH_OPACITY}"/>'
            f'<path d="{hatch}" stroke="{BLUE}" stroke-width="{hw}" stroke-opacity="{HATCH_OPACITY}" stroke-linecap="round"/>'
            f'<g fill="none" stroke="{BLUE}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round">'
            f'<polygon points="{wall}"/><path d="M{f(x1)} {f(y1)}L{f(x2)} {f(y2)}"/></g>'
            f'<g fill="{BLUE}">{dots}</g><circle cx="{f(rx)}" cy="{f(ry)}" r="{r}" fill="{RED}"/>')


def grid_path(L, size):
    lines = []
    k0 = math.floor(-L.ox / L.sq)
    for k in range(k0, k0 + int(size / L.sq) + 3):
        x = L.ox + k * L.sq
        if 0 < x < size:
            lines.append(f'M{f(x)} 0V{f(size)}')
    for k in range(k0, k0 + int(size / L.sq) + 3):
        y = L.oy + k * L.sq
        if 0 < y < size:
            lines.append(f'M0 {f(y)}H{f(size)}')
    return ''.join(lines)


# ---------------------------------------------------------------- web icon
# 64 units, squares of 18: the pattern spans 14..50, centred.
WEB_L = Layout(14, 14, 18)


def web_icon():
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
            f'<rect width="64" height="64" rx="12" fill="{PAPER}"/>'
            f'<path d="{grid_path(WEB_L, 64)}" stroke="{GRID}" stroke-width="1.4"/>'
            + svg_pattern(WEB_L) + '</svg>\n')


# ---------------------------------------------------------------- home screen
# 88 px, squares of 22 that land on the page's own squares (style.css .home-page).
HOME_L = Layout(21.5, 21.5, 22)


def home_svg():
    return ('<svg class="logo" viewBox="0 0 88 88" aria-hidden="true">' + svg_pattern(HOME_L, cls=True) + '</svg>')


# ---------------------------------------------------------------- Android
# Adaptive icon: 108 dp, the visible part is the middle 72, the safe circle 66.
AD_SQ = 18 * 1.05
AD_L = Layout(54 - AD_SQ, 54 - AD_SQ, AD_SQ)


def vector_foreground():
    """drawable-v24/ic_launcher_foreground.xml, the same drawing as a vector."""
    L = AD_L
    def hexa(color, opacity):
        return '#%02x%s' % (round(opacity * 255), color[1:])
    grid = grid_path(L, 108)
    hatch = ''.join(f'M{f(L.p(*a)[0])},{f(L.p(*a)[1])}L{f(L.p(*b)[0])},{f(L.p(*b)[1])}' for a, b in hatch_segments(WALL, HATCH_GAP))
    wall = 'M' + 'L'.join(f'{f(x)},{f(y)}' for x, y in (L.p(*q) for q in WALL)) + 'Z'
    (x1, y1), (x2, y2) = L.p(*DIAG[0]), L.p(*DIAG[1])
    r = DOT_R * L.sq
    def circle(x, y):
        return f'M{f(x - r)},{f(y)}a{f(r)},{f(r)} 0 1,0 {f(2 * r)},0a{f(r)},{f(r)} 0 1,0 {f(-2 * r)},0'
    dots = ''.join(circle(*L.p(*q)) for q in BLUE_DOTS)
    return f'''<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <!-- Made by tools/make-icons.py: the capture pattern on squared paper. -->
    <path android:strokeColor="{GRID}" android:strokeWidth="1.4" android:pathData="{grid}"/>
    <path android:fillColor="{hexa(BLUE, WASH_OPACITY)}" android:pathData="{wall}"/>
    <path android:strokeColor="{hexa(BLUE, HATCH_OPACITY)}" android:strokeWidth="{f(HATCH_W * L.sq)}" android:strokeLineCap="round" android:pathData="{hatch}"/>
    <path android:strokeColor="{BLUE}" android:strokeWidth="{f(WALL_W * L.sq)}" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="{wall}M{f(x1)},{f(y1)}L{f(x2)},{f(y2)}"/>
    <path android:fillColor="{BLUE}" android:pathData="{dots}"/>
    <path android:fillColor="{RED}" android:pathData="{circle(*L.p(*RED_DOT))}"/>
</vector>
'''


def rgba(color, a=1.0):
    c = color.lstrip('#')
    return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16), round(a * 255))


def raster(L, size, px, with_paper, grid_w):
    """Draw the drawing (in `size` units) at px pixels, 8x supersampled."""
    k = 8
    S = px * k / size
    img = Image.new('RGBA', (px * k, px * k), rgba(PAPER) if with_paper else (0, 0, 0, 0))

    def P(u, v):
        x, y = L.p(u, v)
        return (x * S, y * S)

    def layer(draw_fn):
        nonlocal img
        lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
        draw_fn(ImageDraw.Draw(lay))
        img = Image.alpha_composite(img, lay)

    def grid(d):
        g = round(grid_w * S)
        k0 = math.floor(-L.ox / L.sq) - 1
        for i in range(k0, k0 + int(size / L.sq) + 4):
            x = (L.ox + i * L.sq) * S
            d.line([(x, 0), (x, img.height)], fill=rgba(GRID), width=g)
            y = (L.oy + i * L.sq) * S
            d.line([(0, y), (img.width, y)], fill=rgba(GRID), width=g)
    layer(grid)
    layer(lambda d: d.polygon([P(*q) for q in WALL], fill=rgba(BLUE, WASH_OPACITY)))

    def thick(d, a, b, w, color):
        d.line([a, b], fill=color, width=round(w))
        rr = w / 2
        for (x, y) in (a, b):
            d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=color)

    layer(lambda d: [thick(d, P(*a), P(*b), HATCH_W * L.sq * S, rgba(BLUE, HATCH_OPACITY)) for a, b in hatch_segments(WALL, HATCH_GAP)])

    def wall(d):
        pts = [P(*q) for q in WALL]
        for i in range(len(pts)):
            thick(d, pts[i], pts[(i + 1) % len(pts)], WALL_W * L.sq * S, rgba(BLUE))
        thick(d, P(*DIAG[0]), P(*DIAG[1]), WALL_W * L.sq * S, rgba(BLUE))
    layer(wall)

    def dots(d):
        r = DOT_R * L.sq * S
        for q in BLUE_DOTS:
            x, y = P(*q)
            d.ellipse([x - r, y - r, x + r, y + r], fill=rgba(BLUE))
        x, y = P(*RED_DOT)
        d.ellipse([x - r, y - r, x + r, y + r], fill=rgba(RED))
    layer(dots)
    return img.resize((px, px), Image.LANCZOS)


def masked(img, shape):
    k = 8
    w = img.width
    m = Image.new('L', (w * k, w * k), 0)
    d = ImageDraw.Draw(m)
    if shape == 'round':
        d.ellipse([0, 0, w * k - 1, w * k - 1], fill=255)
    else:
        d.rounded_rectangle([0, 0, w * k - 1, w * k - 1], radius=w * k * 0.17, fill=255)
    m = m.resize((w, w), Image.LANCZOS)
    out = Image.new('RGBA', img.size, (0, 0, 0, 0))
    out.paste(img, (0, 0), m)
    return out


DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def main():
    with open(os.path.join(WEB, 'public', 'icon.svg'), 'w') as fh:
        fh.write(web_icon())
    with open(os.path.join(RES, 'drawable-v24', 'ic_launcher_foreground.xml'), 'w') as fh:
        fh.write(vector_foreground())
    # Legacy icons show the middle 72 dp of the adaptive drawing.
    LEG = Layout(AD_L.ox - 18, AD_L.oy - 18, AD_SQ)
    for name, d in DENSITIES.items():
        folder = os.path.join(RES, f'mipmap-{name}')
        raster(AD_L, 108, round(108 * d), False, 1.4).save(os.path.join(folder, 'ic_launcher_foreground.png'), optimize=True)
        leg = raster(LEG, 72, round(48 * d), True, 1.4 * 72 / 48 * 0.75)
        masked(leg, 'square').save(os.path.join(folder, 'ic_launcher.png'), optimize=True)
        masked(leg, 'round').save(os.path.join(folder, 'ic_launcher_round.png'), optimize=True)
    if '--preview' in sys.argv:
        out = sys.argv[sys.argv.index('--preview') + 1]
        raster(WEB_L, 64, 512, True, 1.4).save(out)
    print(home_svg())


if __name__ == '__main__':
    main()
