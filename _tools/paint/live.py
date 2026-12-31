#!/usr/bin/env python3
"""live.py — the same bench, painted so its light can be changed afterwards.

    python3 _tools/paint/live.py                   paint what room.js needs
    python3 _tools/paint/live.py wide --scale 0.5 --out /tmp/x    try one view, small

bench.py works out the light for every stroke, mixes it into the paint, and forgets
it. this keeps it. each stroke here remembers three things: the spot in the room it
stands for (in metres), which way that spot faces, and its own colour with no light on
it. room.js, in the page, does the last step bench.py does, for every stroke, again,
each time the light moves: how far is the lamp, what stands in the way, is the sun in.

so there is one painting and not two. day, dusk and night are the same strokes. the
lamp, its cord and the moths are left off the canvas here, because in the page they move.

what it writes, for each view (wide, and tall for phones), as art/live-<view>-*:
    paint.webp    every stroke in its own colour, unlit
    block.webp    the same, at the end of the block-in (for the replay)
    relief.webp   how thick the paint is
    glow.webp     what shines by itself: the terminal, the meter's glass, the leds
    masks.webp    four plans in one: lit paint | window glass / painted at all | pencil
    strokes.webp  which stroke is on top at each pixel, and when it was blocked in
    room.webp     for each stroke: x y z in the room (to 4 mm), the way it faces, its gloss
    out-*.webp    what is outside the window, by day and by night
    live-lamp.webp   the bulb, lit and not, and the moths
and art/live.js: the camera, the boxes that cast shadows, and where everything is.
"""
import hashlib
import json
import math
import multiprocessing
import os
import sys
import time

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bench                                                                  # noqa: E402
from bench import BULB, DESK, ROOT, VIEWS, WIN, Painter                         # noqa: E402
from engine import Canvas, F, hexc                                                      # noqa: E402
from world import V, unit                                                       # noqa: E402

D = np.float64
PARTS = ("paint", "block", "relief", "glow", "masks", "strokes", "room", "out-day", "out-night")


class Lit(np.ndarray):
    """a colour that remembers what it is the colour of."""
    KEEP = ("P", "N", "alb", "gloss", "first")

    def __new__(cls, rgb, P, N, alb, gloss):
        o = np.asarray(rgb, F).view(cls)
        o.P, o.N, o.alb, o.gloss, o.first = P, N, np.asarray(alb, F), gloss, float(np.mean(rgb))
        return o

    def __array_finalize__(self, o):
        for k in self.KEEP:
            setattr(self, k, getattr(o, k, None))


class LivePainter(Painter):
    def __init__(self, view="wide", scale=1.0, lit=False):
        super().__init__("night", view, scale)
        cv, sc = self.cv, self.sc
        H, W = self.H, self.W
        self.alb = np.zeros((H, W, 3), F)      # own colour of the lit paint
        self.wl = np.zeros((H, W), F)          # how much of the pixel is lit paint
        self.win = np.zeros((H, W), F)         # how much is the world outside
        self.emi = np.zeros((H, W, 3), F)      # how much shines by itself
        self.cover = np.zeros((H, W), F)       # is there paint here at all
        self.table = [(V(0, 0, 0), V(0, 0, 1), 0.0)]
        self.outside = False
        cv.tap = self.keep
        tone = sc.shade

        def shade(P, N, albedo, samples=5, gloss=0.0, view=None, emit=None):
            rgb = tone(P, N, albedo, samples, gloss, view, emit) if lit else np.clip(albedo, 0, 1)
            return Lit(rgb, np.asarray(P, D), np.asarray(N, D), albedo, gloss)
        sc.shade = shade

    # every stroke the engine makes comes through here on its way to the canvas
    def keep(self, color, a, tint, pickup, box):
        y0, y1, x0, x1 = box
        A = a[..., None]
        s = np.s_[y0:y1, x0:x1]
        lit = isinstance(color, Lit) and color.P is not None
        w = float((self.wl[s] * a).sum()) if lit and pickup > 0 else 0.0
        under = (self.alb[s] * A).sum(axis=(0, 1)) / w if w > 1e-3 else None      # the wet paint it drags along, not the bare ground
        self.alb[s] *= 1 - A
        self.emi[s] *= 1 - A
        self.wl[s] *= 1 - a
        self.win[s] *= 1 - a
        self.cover[s] = self.cover[s] * (1 - a) + a
        if lit:
            own = color.alb * (float(np.mean(np.asarray(color))) / max(1e-3, color.first))   # with fill()'s unevenness
            if under is not None:
                own = own * (1 - pickup) + under * pickup
            self.alb[s] += np.clip(own * tint, 0, 1.2) * A
            self.wl[s] += a
            self.table.append((color.P, color.N, color.gloss))
        else:
            if self.outside:
                self.win[s] += a
            else:
                self.emi[s] += np.clip(np.asarray(color, F) * tint, 0, 1.2) * A
            # it shines, so the room's light is nothing to it. but paint shows round its
            # edges, so it borrows the place of whatever it was painted over
            j = np.unravel_index(int(np.argmax(a)), a.shape)
            self.table.append(self.table[int(self.cv.order[y0 + j[0], x0 + j[1]])])

    # ------------------------------------------- the few things done differently
    def window(self, fine=False):
        cv, S, P = self.cv, self.S, self.P
        if not fine:
            self.outside = True
            super().window(False)
            self.outside = False
            return
        x0, x1, y0, y1 = WIN
        y1v = 1.72
        mk = bench.Mask([P(V(x0, y1v, 0)), P(V(x1, y1v, 0)), P(V(x1, y0, 0)), P(V(x0, y0, 0))], self.W, self.H, feather=0.7)
        glass = V(0.62, 0.68, 0.80)
        for i in range(8):                                              # louvres: real glass now, so the lamp finds them
            y = y0 + (y1v - y0) * i / 7
            for k in range(3):
                xa, xb = x0 + (x1 - x0) * k / 3, x0 + (x1 - x0) * (k + 1) / 3
                q = V((xa + xb) / 2, y, 0.004)
                cv.line(P(V(xa, y, 0)), P(V(xb, y, 0)), 2.4 * S, self.lit(q, unit(V(0.1, 0.5, 0.8)), glass, gloss=0.3),
                        alpha=0.55, clip=mk, dry=0.4, jitter=0.02)
        iron = V(0.040, 0.040, 0.050)
        for bx in self.bars():
            for k in range(4):                                          # in lengths, so light can run along them
                ya, yb = y0 + (y1v - y0) * k / 4, y0 + (y1v - y0) * (k + 1) / 4
                a, b = P(V(bx, ya, 0.012)), P(V(bx, yb, 0.012))
                q = V(bx, (ya + yb) / 2, 0.02)
                cv.line(a, b, max(2.2 * S, self.px(q, 0.012)), self.lit(q, V(0, 0, 1), iron), dry=0.12, jitter=0.03, rag=1.0,
                        taper=(0.02, 0.02))
                cv.line((a[0] + 2.6 * S, a[1]), (b[0] + 2.6 * S, b[1]), 1.6 * S,
                        self.lit(q, unit(V(0.85, 0.05, 0.5)), V(0.42, 0.36, 0.30)), alpha=0.55, dry=0.5)
        for yb in (y0 + 0.11, y0 + 0.33, y0 + 0.55):
            cv.line(P(V(x0, yb, 0.012)), P(V(x1, yb, 0.012)), 2.6 * S, self.lit(V((x0 + x1) / 2, yb, 0.02), V(0, 0, 1), iron), dry=0.12)
        fr, t = V(0.80, 0.80, 0.74), 0.032
        for a, b, c, d in [(x0 - t, x0, y0 - t, y1v), (x1, x1 + t, y0 - t, y1v), ((x0 + x1) / 2 - 0.02, (x0 + x1) / 2 + 0.02, y0, y1v),
                           (x0 - t, x1 + t, y0 - t, y0)]:
            qq = [V(a, d, 0.02), V(b, d, 0.02), V(b, c, 0.02), V(a, c, 0.02)]
            self.plane_fill(qq, V(0, 0, 1), fr, V(0, 1, 0) if (b - a) < (d - c) else V(1, 0, 0), 9, 46, dry=0.25, coljit=0.04)
        sill = bench.Box(((x0 + x1) / 2, y0 - t - 0.010, 0.022), (x1 - x0 + 0.10, 0.020, 0.044))
        self.box(sill, fr * 1.05, w=9, l=50, dry=0.2)

    def desk(self, fine=False):
        if not fine:
            return super().desk(False)
        S = self.S                                                      # shorter strokes: the bars' shadows have to cross them
        quad = [V(-1.9, DESK, 0.0), V(1.9, DESK, 0.0), V(1.9, DESK, 1.5), V(-1.9, DESK, 1.5)]
        N = V(0, 1, 0)
        self.plane_fill(quad, N, self.desk_albedo, V(1, 0, 0), 13, 44, gloss=0.9, bounds=self.clipped(quad), density=1.0,
                        dry=0.4, coljit=0.05, angjit=0.03, feather=0, samples=5, pickup=0.2)
        for i in range(1, 9):
            z = i * 0.128
            for k in range(25):                                         # and the gaps between the planks, in short lengths
                xa, xb = -1.5 + k * 0.12, -1.38 + k * 0.12
                self.cv.line(self.P(V(xa, DESK, z)), self.P(V(xb, DESK, z)), 2.2 * S,
                             self.lit(V((xa + xb) / 2, DESK, z), N, V(0.10, 0.06, 0.04)), alpha=0.7, dry=0.5, scumble=0.2)
        a, b = self.P(V(-1.6, DESK + 0.002, 0.004)), self.P(V(1.6, DESK + 0.002, 0.004))
        self.cv.line(a, b, 4 * S, self.sc.tone(V(0.02, 0.022, 0.05)), alpha=0.8, dry=0.3)

    def panel(self, fine=False):
        line = self.cv.line                                             # the lamp's smear in the glass is left out: the page has the real one
        self.cv.line = lambda *a, **k: None if k.get("glaze") else line(*a, **k)
        super().panel(fine)
        del self.cv.line

    def bulb(self, fine=False):
        """not on the canvas: in the page the lamp can be picked up."""

    def moths(self):
        """nor these. they go where the lamp goes."""

    def cursor(self):
        """where the terminal's cursor is, 0..1, so it can blink. panel() draws it."""
        v, q = 0.095 + 14 * 0.054, []
        for u in (0.232, 0.265):
            x, y = self.P(self.scr.at(u * 2 - 1, 1 - v * 2, 1.02))
            q += [x / self.W, y / self.H]
        half = max(1.8, self.px(self.scr.c, 0.0052)) * 1.25 / self.H
        return [q[0], min(q[1], q[3]) - half, q[2], max(q[1], q[3]) + half]

    # the block-in's own colours have to be kept at the moment it ends
    def planner(self, fine=False):
        if fine and not hasattr(self, "alb_block"):
            self.alb_block = own_colour(self.alb, self.wl)
        super().planner(fine)

    def wall(self, fine=False):
        super().wall(fine)
        self.n_wall = self.cv.n


def own_colour(alb, w):
    """the paint's colour, with the colour under its edges spread outwards, so a
    lossy picture has nothing sharp to ring at."""
    c = alb / np.maximum(w, 1e-3)[..., None]
    m = (w > 0.25).astype(F)
    k = (0, 0)
    num, den = cv2.GaussianBlur(c * m[..., None], k, 6), cv2.GaussianBlur(m, k, 6)
    far = num / np.maximum(den, 1e-3)[..., None]
    t = np.clip((w - 0.05) / 0.3, 0, 1)[..., None]
    return np.clip(c * t + far * (1 - t), 0, 1)


def outside(mode, view, scale):
    """the world beyond the glass, on its own."""
    p = Painter(mode, view, scale)
    p.window(False)
    x0, x1, y0, _ = WIN
    a, b = p.P(V(x0, 1.72, 0)), p.P(V(x1, y0, 0))
    l, t, r, btm = max(0, int(a[0]) - 4), max(0, int(a[1]) - 4), int(b[0]) + 4, int(b[1]) + 4
    return p.cv.rgb[t:btm, l:r], [l / p.W, t / p.H, (r - l) / p.W, (btm - t) / p.H]


def on_top(order, size):
    """which stroke owns each pixel of a smaller picture: a vote, so bristle marks
    don't leave a dust of strays behind."""
    w, h = size
    H, W = order.shape
    xs = ((np.arange(w * 3) + 0.5) * W / (w * 3)).astype(int)
    ys = ((np.arange(h * 3) + 0.5) * H / (h * 3)).astype(int)
    o = order[ys][:, xs].astype(np.int32).reshape(h, 3, w, 3).transpose(0, 2, 1, 3).reshape(h, w, 9)
    votes = (o[..., :, None] == o[..., None, :]).sum(-1)
    top = np.take_along_axis(o, votes.argmax(-1)[..., None], -1)[..., 0]
    for _ in range(2):                                                  # then let lone pixels join a neighbour
        p = np.pad(top, 1, mode="edge")
        nb = np.stack([p[1 + dy:1 + dy + h, 1 + dx:1 + dx + w] for dy in (-1, 0, 1) for dx in (-1, 0, 1)], -1)
        v = (nb[..., :, None] == nb[..., None, :]).sum(-1)
        own = v[..., 4]
        best = np.take_along_axis(nb, v.argmax(-1)[..., None], -1)[..., 0]
        top = np.where(own <= 2, best, top)
    return top


def spread(top, bare):
    """the ragged edge is half paint, half bare canvas. a pixel no stroke owns goes to the
    nearest one that does, so the edge is lit like the paint beside it."""
    empty = (top <= bare).astype(np.uint8)
    _, lab = cv2.distanceTransformWithLabels(empty, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    owner = np.zeros(lab.max() + 1, top.dtype)
    owner[lab[empty == 0]] = top[empty == 0]
    return np.where(empty == 1, owner[lab], top)


def finished(top, spots, n_block):
    """the stroke by which each thing on the desk can be recognised: a seventh of the
    way through its finishing strokes. the page inks the words as the replay gets there."""
    h, w = top.shape
    out = {}
    for k, (x, y, sw, sh) in spots.items():
        o = top[int(y * h):int((y + sh) * h) + 1, int(x * w):int((x + sw) * w) + 1]
        o = np.sort(o[o > n_block])
        out[k] = int(o[len(o) // 7]) if len(o) else n_block
    return out


LO, HI = V(-2.0, 0.6, -0.1), V(2.0, 2.1, 1.6)      # the corners of the box every stroke is in
GLOSS = (0.0, 0.3, 0.5, 0.9)


def room_table(tb):
    """two pixels a stroke. first: x y z. second: their last two bits and the gloss,
    then the way it faces, as a point on an unfolded octahedron."""
    P, N, G = (np.array([r[i] for r in tb], D) for i in range(3))
    q = (np.clip((P - LO) / (HI - LO), 0, 1) * 1023 + 0.5).astype(int)
    n = N / np.abs(N).sum(1, keepdims=True)
    u, v, back = n[:, 0].copy(), n[:, 1].copy(), n[:, 2] < 0
    sign = lambda a: np.where(a >= 0, 1, -1)                             # noqa: E731
    u[back] = (1 - np.abs(n[back, 1])) * sign(n[back, 0])
    v[back] = (1 - np.abs(n[back, 0])) * sign(n[back, 1])
    g = np.abs(G[:, None] - np.array(GLOSS)[None]).argmin(1)
    low = (q[:, 0] & 3) | (q[:, 1] & 3) << 2 | (q[:, 2] & 3) << 4 | g << 6
    rows = -(-len(tb) // 256)
    im = np.zeros((rows * 2, 256, 3), np.uint8)
    i = np.arange(len(tb))
    im[i // 256, i % 256] = q >> 2
    im[rows + i // 256, i % 256] = np.stack([low, np.round(u * 127 + 128), np.round(v * 127 + 128)], 1).astype(np.uint8)
    return im


def save_webp(img, path, q):
    a = img if img.dtype == np.uint8 else (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)
    if a.ndim == 3:
        a = cv2.cvtColor(a, cv2.COLOR_RGB2BGR)
    cv2.imwrite(path, a, [cv2.IMWRITE_WEBP_QUALITY, q])                 # above 100 is lossless


class Loose(Canvas):
    """a canvas with nothing on it, not even a ground: what is painted can be lifted off."""

    def __init__(self, W, H, seed):
        super().__init__(W, H, (0, 0, 0), seed)
        self.a = np.zeros((H, W), F)
        self.tap = self.keep

    def keep(self, color, a, tint, pickup, box):
        s = np.s_[box[0]:box[1], box[2]:box[3]]
        self.a[s] = self.a[s] * (1 - a) + a

    def lift(self, relief=0.42):
        """the paint and how opaque it is. colour is undone from the black it was laid on."""
        c = self.render(relief=relief, grain=0)
        return np.dstack([np.clip(c / np.maximum(self.a, 0.02)[..., None], 0, 1), self.a])


def lamp_sprite(lit, w=240, h=300):
    """the bulb and its holder, near enough to touch. the glass is centred on w/2, h-110."""
    cv = Loose(w, h, 31)
    r, bx, by, rr = cv.rng, w / 2, h - 110, 62
    cord = hexc("07080f") if lit else hexc("24252b")
    hw = 70
    hy = by - 128
    cv.line((bx, hy - hw * 0.72), (bx, hy + hw * 0.80), hw, cord, dry=0.05, rag=2, taper=(0.02, 0.02))
    cv.line((bx - hw * 0.30, hy - hw * 0.5), (bx - hw * 0.30, hy + hw * 0.62), hw * 0.16, hexc("c9712f") if lit else hexc("6d7480"),
            alpha=0.85, dry=0.35)
    if lit:
        for mul, c, n in [(1.12, "ff9d2e", 9), (0.96, "ffc45a", 8), (0.80, "ffe7ae", 7), (0.60, "fff6dc", 5), (0.36, "ffffff", 3)]:
            for i in range(n):
                a0 = 6.283 * i / n + r.uniform(-0.3, 0.3)
                d = rr * mul * 0.42
                cv.dab(bx + math.cos(a0) * d, by + math.sin(a0) * d, rr * mul * 0.95, hexc(c), ang=a0 + 1.57, stretch=1.25,
                       dry=0.08, jitter=0.03, thick=1.7, soft=0.3)
    else:
        for mul, c in [(1.0, "aab6bd"), (0.75, "d3dcdf"), (0.4, "eef3f4")]:
            for i in range(6):
                a0 = 6.283 * i / 6 + r.uniform(-0.3, 0.3)              # all the way round, so the wall doesn't show through
                cv.stroke(bench.circle(np.array([bx, by]), rr * mul * 0.55, a0, a0 + 2.6, 7), rr * mul * 0.9, hexc(c), dry=0.12, jitter=0.03)
        cv.dab(bx - rr * 0.35, by - rr * 0.18, rr * 0.4, hexc("ffffff"), ang=1.2, stretch=1.8)
        cv.line((bx - 4, by - rr * 0.5), (bx + 4, by + rr * 0.3), 4, hexc("6d727a"), alpha=0.8)
    return cv.lift()


MOTHS = [("d9799c", "8a8a3a"), ("f3d3da", "f1d873"), ("bfe3c0", "f4f4e0")]      # elephant hawk-moth, rosy maple, luna


def moth_sprite(kind, pose, size=112):
    """head up. pose 0 wings spread, 1 half way, 2 nearly shut."""
    wing, body = (hexc(c) for c in MOTHS[kind])
    cv = Loose(size, size, 41 + kind)
    c, w = size / 2, size * 0.80
    open_ = (1.0, 0.70, 0.34)[pose]
    for sgn in (-1, 1):
        cv.dab(c + sgn * w * 0.20 * open_, c + w * 0.20, w * 0.25 * (0.5 + 0.5 * open_), wing * 0.82, ang=1.57 - sgn * 0.55 * open_,
               stretch=1.5, dry=0.3, jitter=0.08)
    for sgn in (-1, 1):
        cv.dab(c + sgn * w * 0.28 * open_, c - w * 0.06 - w * 0.06 * (1 - open_), w * 0.36 * (0.45 + 0.55 * open_), wing,
               ang=-1.57 + sgn * (0.35 + 0.75 * open_), stretch=1.75, dry=0.3, jitter=0.08, thick=1.3)
    cv.line((c, c - w * 0.22), (c, c + w * 0.24), max(3.0, w * 0.13), body, dry=0.1)
    return cv.lift()


def sprites(out):
    """one sheet: the bulb lit, the bulb out, then three moths across and their three poses down."""
    sheet = np.zeros((336, 240 * 2 + 112 * 3, 4), F)
    sheet[:300, :240] = lamp_sprite(True)
    sheet[:300, 240:480] = lamp_sprite(False)
    for k in range(3):
        for pose in range(3):
            sheet[pose * 112:(pose + 1) * 112, 480 + k * 112:480 + (k + 1) * 112] = moth_sprite(k, pose)
    a = (np.clip(sheet, 0, 1) * 255 + 0.5).astype(np.uint8)
    cv2.imwrite(os.path.join(out, "live-lamp.webp"), cv2.cvtColor(a, cv2.COLOR_RGBA2BGRA), [cv2.IMWRITE_WEBP_QUALITY, 86])


def row_sum(path):
    """one row of a picture that has to arrive exactly, and its sum. room.js adds it up again,
    so a browser that reads the numbers differently gets the ordinary painting instead."""
    im = cv2.cvtColor(cv2.imread(path), cv2.COLOR_BGR2RGB)
    y, h = im.shape[0] // 2, 2166136261
    for b in im[y].ravel().tolist():
        h = ((h ^ b) * 16777619) & 0xffffffff
    return [y, h]


def export(view, out, scale=1.0):
    t0 = time.time()
    p = LivePainter(view, scale)
    p.paint(log=lambda *_: None)
    cv = p.cv
    full = VIEWS[view][6]
    full = (int(full[0] * min(1, scale)), int(full[1] * min(1, scale)))
    half = (full[0] // 2, full[1] // 2)
    rs = lambda im, size: cv2.resize(im, size, interpolation=cv2.INTER_AREA)   # noqa: E731
    base = os.path.join(out, f"live-{view}-")
    save_webp(rs(own_colour(p.alb, p.wl), full), base + "paint.webp", 80)
    save_webp(rs(p.alb_block, half), base + "block.webp", 60)
    h = cv2.GaussianBlur(cv.h, (0, 0), 0.75)
    save_webp(rs(h / 1.6, full), base + "relief.webp", 62)
    save_webp(rs(p.emi, full), base + "glow.webp", 78)
    pencil = np.abs(p.under - p.ground).max(-1) / np.abs(p.pencil - p.ground).max()
    masks = np.vstack([np.hstack([rs(p.wl, half), rs(p.win, half)]), np.hstack([rs(p.cover, half), rs(pencil.astype(F), half)])])
    save_webp(masks, base + "masks.webp", 72)
    top = spread(on_top(cv.order, half), p.n_under)
    first = spread(on_top(p.order_block, half), p.n_under)
    when = np.where(top > p.n_block, 1 + 254 * np.clip((first - p.n_under) / max(1, p.n_block - p.n_under), 0, 1), 0)
    ids = np.stack([top >> 8, top & 255, when.astype(np.int32)], -1).astype(np.uint8)
    save_webp(ids, base + "strokes.webp", 101)
    save_webp(room_table(p.table), base + "room.webp", 101)
    c = p.cam
    meta = {"w": full[0], "h": full[1], "strokes": int(cv.n), "n": [int(p.n_under), int(p.n_wall), int(p.n_block)], "box": [LO.tolist(), HI.tolist()],
            "cam": {"pos": c.pos.tolist(), "f": c.f.tolist(), "r": c.r.tolist(), "u": c.u.tolist(), "k": c.k / p.W},
            "spots": p.spots(), "cursor": p.cursor(), "done": finished(top, p.spots(), p.n_block)}
    for mode in ("night", "day"):
        im, rect = outside(mode, view, scale)
        k = full[0] / p.W * 0.8
        save_webp(cv2.resize(im, (int(im.shape[1] * k), int(im.shape[0] * k)), interpolation=cv2.INTER_AREA), base + f"out-{mode}.webp", 72)
        meta["win"] = [round(v, 5) for v in rect]
    meta["boxes"] = [[*b.c.tolist(), *b.h.tolist(), *b.R.T.ravel().tolist()] for b in p.sc.boxes if b.shadow and max(b.h) > 0.0086]
    meta["balls"] = [[*b.c.tolist(), 0.0095] for b in p.sc.boxes if b.shadow and max(b.h) <= 0.0086]
    meta["sum"] = [row_sum(base + "strokes.webp"), row_sum(base + "room.webp")]
    meta["v"] = hashlib.sha1(b"".join(open(base + p + ".webp", "rb").read() for p in PARTS)).hexdigest()[:8]
    n = lambda v: [n(x) for x in v] if isinstance(v, list) else round(v, 5) if isinstance(v, float) else v     # noqa: E731
    meta = {k: ({a: n(b) for a, b in v.items()} if isinstance(v, dict) else n(v)) for k, v in meta.items()}
    print(f"  {view:5s} {cv.n} strokes, {time.time() - t0:.0f}s", flush=True)
    return view, meta


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    opt = {sys.argv[i]: sys.argv[i + 1] for i in range(1, len(sys.argv) - 1) if sys.argv[i].startswith("--")}
    out = opt.get("--out", os.path.join(ROOT, "art"))
    args = [a for a in args if a not in opt.values()] or ["wide", "tall"]
    os.makedirs(out, exist_ok=True)
    try:
        os.nice(10)                                                     # patient work: step aside for everything else
    except OSError:
        pass
    sprites(out)
    with multiprocessing.Pool(min(len(args), os.cpu_count() or 1)) as pool:      # the two views have nothing to do with each other
        metas = dict(pool.starmap(export, [(v, out, float(opt.get("--scale", 1.0))) for v in args]))
    with open(os.path.join(out, "live.js" if len(args) > 1 else f"live-{args[0]}.js"), "w") as f:
        f.write("/* written by _tools/paint/live.py. the room, and where every stroke stands in it */\n")
        f.write("window.DSROOM=" + json.dumps(metas, separators=(",", ":")) + ";\n")
