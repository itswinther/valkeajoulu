"""The scan of Senate Square without the market: an empty square with its real paving.

The walk was filmed among a Christmas market's stalls and visitors, looking up at the buildings. What stood on the
square between the camera and the buildings is therefore only half seen, and the ground behind it never. This step

  1. takes away every splat that stands in the open square (stalls, carousel, people, vehicles and the smears between
     them), and keeps the statue with its garden, the four lamps round it and the Christmas tree;
  2. lays the ground again as flat splats: fields of the square's own paving, cut from a picture of the ground that
     was put together from the video frames, repeated on the square's own grid of light stone
     bands (measured in that picture: 3.15 x 3.22 m), with its border, kerbs, streets and pavements;
  3. closes what the crowd hid at the foot of things: the lowest steps of the stairs continue the slope of those above
     in their colours, and the lowest metres of the walls beside them, of the tree and of the lamp posts repeat what
     is right above them. A banner of 2026 on the wall goes the same way.

  4. puts a plain sky behind everything, for the parts of the sky the video never showed.

The buildings, the statue and everything higher are not touched. Measures are in metres in the square's own frame: a runs from the
statue to the Cathedral, b along the front of the Cathedral, both from the statue's centre.

The page's scene is made with the defaults from the scan without the splats that never cover two pixels:

    python pipeline/scan/clear_square.py --ply px2.ply --transform scene_transform.json --ground ground.npz --out out.ply
"""
import argparse
import json
import os
import sys

import numpy as np
from scipy.ndimage import gaussian_filter

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from splats import read_ply, rgb_to_sh0, write_ply  # noqa: E402

STATUE = (28.0, 17.5)  # page x, z
TURN = np.radians(13.9)  # from the page's x axis to a
HALF_A, HALF_B = 31.1, 55.7  # statue to the kerb
CLEAR_A, CLEAR_B = (-57.0, 43.5), (-78.0, 95.0)  # what is cleared: from the south facades to the stairs
CLEAR_Y = 15.0
LAMPS = [(21.2, 13.2), (32.0, 10.3), (35.0, 21.5), (24.0, 24.3)]  # page x, z
TREE = (49.5, 11.3)
STAIRS_B, STAIR_FOOT, STAIR_SLOPE, STAIR_JOIN = (-33.0, 31.5), 41.1, 0.51, 50.4  # the lower flight, and where the scan takes over
WALL_A = (43.5, 46.6)
PITCH_A, PITCH_B, LINE_A, LINE_B = 3.15, 3.22, -9.82, -45.71  # the grid of light bands


def to_square(x, z):
    c, s = np.cos(TURN), np.sin(TURN)
    return c * (x - STATUE[0]) - s * (z - STATUE[1]), s * (x - STATUE[0]) + c * (z - STATUE[1])


def to_page_xz(a, b):
    c, s = np.cos(TURN), np.sin(TURN)
    return STATUE[0] + c * a + s * b, STATUE[1] - s * a + c * b


def stair_y(a):
    """Height of the stairs at a: a lower flight, a landing, an upper flight (measured from the splats)."""
    return np.interp(a, [STAIR_FOOT, 50.6, 52.2, 60.0, 72.0], [0.0, (50.6 - STAIR_FOOT) * STAIR_SLOPE, 5.1, 8.9, 9.3])


def standing(page, size, statue_r, tree_r):
    """True for a splat that goes."""
    a, b = to_square(page[:, 0], page[:, 2])
    y = page[:, 1]
    go = (a > CLEAR_A[0]) & (a < CLEAR_A[1]) & (b > CLEAR_B[0]) & (b < CLEAR_B[1]) & (y < CLEAR_Y)
    r = np.hypot(a, b)
    keep = (r < statue_r) & (y > np.where(r > 3.6, 0.12, -0.4)) & ((r < 5.0) | (y > 1.5)) & (size < 1.5)
    for x, z in (LAMPS[0], LAMPS[3]):  # the two best seen; the other two are drawn from them (copies)
        keep |= (np.hypot(page[:, 0] - x, page[:, 2] - z) < 0.9) & (y > 1.3) & (size < 1.0)
    d = np.hypot(page[:, 0] - TREE[0], page[:, 2] - TREE[1])
    keep |= (d < np.clip(tree_r * (1.15 - y / 25.0), 1.0, tree_r)) & (y > TREE_LOW) & (size < 1.5)
    go &= ~keep
    # the foot of the stairs, and people standing on them
    on = (b > STAIRS_B[0]) & (b < STAIRS_B[1]) & (a > CLEAR_A[1] - 3)
    go |= on & (a < STAIR_JOIN) & (y < stair_y(a) + 2.6) & (y > -3)
    over = y - stair_y(a)
    go |= on & (a < 71.0) & (over > 0.35) & (over < 2.6)
    # the foot of the walls, and the wall right of the stairs up to its railing
    wall = (a > WALL_A[0] - 1) & (a < WALL_A[1])
    go |= wall & (b < STAIRS_B[0]) & (b > -69.5) & (y < 2.0)
    go |= wall & (b > STAIRS_B[1]) & (b < 69.5) & (y < 5.45)
    return go


TREE_LOW = 3.4


def copies(page, go, rng):
    """(index, new page position) of the splats that are repeated to close what the crowd hid."""
    a, b = to_square(page[:, 0], page[:, 2])
    y = page[:, 1]
    idx, pos = [], []

    def add(m, na, nb, ny):
        i = np.flatnonzero(m)
        x, z = to_page_xz(na[i], nb[i])
        idx.append(i)
        pos.append(np.stack([x, ny[i], z], 1))

    wall = ~go & (a > WALL_A[0]) & (a < WALL_A[1]) & (b > -69.0) & (b < STAIRS_B[0])
    add(wall & (y > 2.0) & (y < 4.0), a, b, y - 2.0)
    add(wall & (y > 2.0) & (y < 5.45), a, -b - 1.0, y)
    add(wall & (y > 2.0) & (y < 4.0), a, -b - 1.0, y - 2.0)
    ta, tb = to_square(*TREE)
    d = np.hypot(a - ta, b - tb)
    skirt = ~go & (d < 5.4) & (y > TREE_LOW) & (y < TREE_LOW + 2.2)
    c, s = np.cos(2.0), np.sin(2.0)  # turned, so the branches do not repeat right below themselves
    ra, rb = c * (a - ta) - s * (b - tb), s * (a - ta) + c * (b - tb)
    add(skirt, ta + ra * 1.03, tb + rb * 1.03, y - 2.2)
    for src, dst in ((0, 0), (3, 3), (0, 1), (3, 2)):
        (la, lb), (na, nb) = to_square(*LAMPS[src]), to_square(*LAMPS[dst])
        d = np.hypot(a - la, b - lb)
        add(~go & (d < 0.6) & (y > 1.3) & (y < 2.6), a + na - la, b + nb - lb, y - 1.3)
        if src != dst:
            add(~go & (d < 0.9) & (y > 1.3) & (y < 6.0), a + na - la, b + nb - lb, y)
    return np.concatenate(idx), np.concatenate(pos)


def steps_of_stairs(page, col, rng):
    """The lowest steps: a light tread and a dark riser each, blocks of slightly different stone."""
    a, b = to_square(page[:, 0], page[:, 2])
    above = (b > STAIRS_B[0]) & (b < STAIRS_B[1]) & (a > 53) & (a < 59) & (np.abs(page[:, 1] - stair_y(a)) < 0.3)
    stone = np.median(col[above], 0)
    rise, n = 0.155, int(round((STAIR_JOIN - STAIR_FOOT) * STAIR_SLOPE / 0.155))
    run, w = rise / STAIR_SLOPE, 0.16
    bs = np.arange(STAIRS_B[0], STAIRS_B[1], w)
    pos, rgb, sc = [], [], []
    for k in range(n):
        y0, a0 = k * rise, STAIR_FOOT + k * run
        block = rng.normal(1.0, 0.07, len(bs) // 7 + 2)[np.arange(len(bs)) // 7]
        for da, y, light, s3 in ((0.0, y0 + rise / 2, 0.72, (0.02, rise * 0.5, w * 0.6)),
                                 (run / 2, y0 + rise, 1.12, (run * 0.42, 0.012, w * 0.6))):
            x, z = to_page_xz(np.full(len(bs), a0 + da), bs)
            pos.append(np.stack([x, np.full(len(bs), y), z], 1))
            rgb.append(np.clip(stone * light * block[:, None] * rng.normal(1, 0.03, (len(bs), 1)), 0, 1))
            sc.append(np.repeat([s3], len(bs), 0))
    print("stairs stone", np.round(stone, 3), "steps", n)
    return np.concatenate(pos), np.concatenate(rgb).astype(np.float32), np.concatenate(sc)


def sky(page_centre=(20.0, 0.0, 5.0), radius=380.0, step=0.075):
    """A plain dome behind everything, where nobody filmed the sky: its colours go on from those that were filmed."""
    pos, rgb = [], []
    for el in np.arange(0.10, np.pi / 2, step):
        n = max(1, int(round(2 * np.pi * np.cos(el) / step)))
        az = (np.arange(n) + 0.5 * (int(el / step) % 2)) * 2 * np.pi / n
        pos.append(np.stack([np.cos(el) * np.cos(az), np.full(n, np.sin(el)), np.cos(el) * np.sin(az)], 1))
        up = np.clip((np.degrees(el) - 25) / 50, 0, 1)
        rgb.append(np.repeat([(1 - up) * np.array([0.765, 0.805, 0.835]) + up * np.array([0.67, 0.725, 0.775])], n, 0))
    pos = np.concatenate(pos) * radius + np.array(page_centre)
    return pos, np.concatenate(rgb).astype(np.float32), np.full((len(pos), 3), radius * step * 0.75)


class Paving:
    """Pieces of the ground picture, evened out in brightness, repeated by mirroring."""

    def __init__(self, path):
        d = np.load(path)
        self.rgb, (self.a0, self.b0), self.cell = d["rgb"].astype(np.float32) / 255, d["origin"], float(d["cell"])
        P, Q = PITCH_A, PITCH_B
        # mean colours of the pieces in the picture, drawn a little towards each other: they were filmed in different light
        F, B, S, L = (np.array(v, np.float32) for v in ((0.385, 0.357, 0.357), (0.375, 0.365, 0.362), (0.41, 0.392, 0.387), (0.485, 0.46, 0.458)))
        self.fields = [self.piece(LINE_A - P, LINE_A, LINE_B - Q, LINE_B, F), self.piece(LINE_A - 2 * P, LINE_A - P, LINE_B - Q, LINE_B, F),
                       self.piece(LINE_A - 2 * P, LINE_A - P, LINE_B - 2 * Q, LINE_B - Q, F)]
        self.border = self.piece(26.75, 29.3, 8.3, 12.3, B)
        self.street = self.piece(33.9, 37.1, 12.0, 18.8, S)
        self.slabs = self.piece(39.05, 40.8, 15.5, 19.0, L)

    def piece(self, a0, a1, b0, b1, tone):
        i = [round((v - o) / self.cell) for v, o in ((a0, self.a0), (a1, self.a0), (b0, self.b0), (b1, self.b0))]
        p = self.rgb[i[2]:i[3], i[0]:i[1]].copy()
        lum = p.mean(-1)
        bad = (lum < 0.45 * np.median(lum)) | (lum > 1.9 * np.median(lum))  # holes in the picture and glints
        flipped = p[::-1, ::-1]
        p[bad] = np.where(bad[::-1, ::-1][bad][:, None], np.median(p[~bad], 0), flipped[bad])
        # take out the slow change of light and colour across the piece: only detail finer than half a metre stays
        slow = np.stack([gaussian_filter(p[..., c], 0.45 / self.cell, mode="nearest") for c in range(3)], -1)
        p = p / np.clip(slow, 0.03, None) * tone
        print("piece", [round(x, 2) for x in (a0, a1, b0, b1)], "mean", np.round(p.mean((0, 1)), 3), "bad", round(float(bad.mean()), 3))
        return p

    @staticmethod
    def levels(p):
        out = [p]
        while min(out[-1].shape[:2]) > 3:
            q = out[-1][: out[-1].shape[0] // 2 * 2, : out[-1].shape[1] // 2 * 2]
            out.append((q[::2, ::2] + q[1::2, ::2] + q[::2, 1::2] + q[1::2, 1::2]) / 4)
        return out

    def sample(self, piece, u, v, step):
        """piece at (u, v) in 0..1, averaged over `step` metres."""
        lv = self.levels(piece)
        k = min(max(int(round(np.log2(step / self.cell))), 0), len(lv) - 1)
        q = lv[k]
        return q[np.clip((v * q.shape[0]).astype(int), 0, q.shape[0] - 1), np.clip((u * q.shape[1]).astype(int), 0, q.shape[1] - 1)]

    def mirrored(self, piece, a, b, step):
        h, w = piece.shape[0] * self.cell, piece.shape[1] * self.cell
        u, v = (a / w) % 2, (b / h) % 2
        return self.sample(piece, np.where(u > 1, 2 - u, u), np.where(v > 1, 2 - v, v), step)

    def colour(self, a, b, step):
        out = np.zeros((len(a), 3), np.float32)
        south = a < 0
        e = np.maximum(np.abs(a) - HALF_A, np.abs(b) - HALF_B)  # metres outside the square's kerb
        ga, gb = (a - LINE_A) / PITCH_A, (b - LINE_B) / PITCH_B
        ia, ib = np.floor(ga).astype(int), np.floor(gb).astype(int)
        h = ((ia * 73856093) ^ (ib * 19349663)) & 0x7FFFFFFF
        which, fu, fv = h % 3, (h // 3) % 2, (h // 7) % 2
        u, v = ga - ia, gb - ib
        u, v = np.where(fu == 1, 1 - u, u), np.where(fv == 1, 1 - v, v)
        for k in range(3):
            m = which == k
            out[m] = self.sample(self.fields[k], u[m], v[m], step)
        edge = np.minimum(np.minimum(ga - ia, 1 - ga + ia) * PITCH_A, np.minimum(gb - ib, 1 - gb + ib) * PITCH_B)
        line = np.clip((0.15 + step / 2 - edge) / step, 0, 1)[:, None] * min(1.0, 0.3 / step)
        out = out * (1 - 0.6 * line) + 0.6 * line * np.array([0.47, 0.47, 0.475], np.float32)
        m = e > -4.6
        out[m] = self.mirrored(self.border, a[m], b[m], step)
        band = ((e > -4.75) & (e < -4.45)) | ((e > -1.65) & (e < -1.35))
        out[band] = out[band] * 0.5 + 0.5 * np.array([0.43, 0.44, 0.455], np.float32)
        m = e > 0
        out[m] = self.mirrored(self.street, a[m], b[m], step)
        wide = np.where(south & (np.abs(a) - HALF_A > np.abs(b) - HALF_B), 10.0, 6.3)
        m = e > wide
        out[m] = self.mirrored(self.slabs, a[m], b[m], step)
        r = np.hypot(a, b)  # the garden round the statue as filmed
        i, j = ((b - self.b0) / self.cell).astype(int), ((a - self.a0) / self.cell).astype(int)
        near = (r < 5.3)
        if near.any():
            seen = self.rgb[i[near], j[near]]
            ok = seen.sum(1) > 0.05
            soil = np.array([0.13, 0.15, 0.09], np.float32)
            out[near] = np.where(ok[:, None], np.minimum(seen, 0.42), soil)
        m = ((e > -0.1) & (e < 0.12))
        out[m] *= 0.45  # the kerb's shadow line
        m = (e > wide) & (e < wide + 0.3)
        out[m] = out[m] * 0.5 + 0.5 * np.array([0.46, 0.445, 0.44], np.float32)
        return out


def ground_points(paving, near, steps):
    """Cells of the ground, finer round the viewpoint. near: (a, b); steps: [(radius, cell)], the last to the edges."""
    A0, A1, B0, B1 = CLEAR_A[0] - 3, CLEAR_A[1] + 1.0, CLEAR_B[0] - 6, CLEAR_B[1]
    pts, inner = [], 0.0
    for radius, g in steps:
        ia, ib = np.meshgrid(np.arange(A0, A1, g) + g / 2, np.arange(B0, B1, g) + g / 2)
        a, b = ia.ravel(), ib.ravel()
        d = np.hypot(a - near[0], b - near[1])
        m = (d >= inner - g * 0.5) & (d < radius)
        pts.append((a[m], b[m], np.full(m.sum(), g)))
        inner = radius
    return [np.concatenate(v) for v in zip(*pts)]


def quat_from_matrix(m):
    w = np.sqrt(max(0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2
    x = np.copysign(np.sqrt(max(0, 1 + m[0, 0] - m[1, 1] - m[2, 2])) / 2, m[2, 1] - m[1, 2])
    y = np.copysign(np.sqrt(max(0, 1 - m[0, 0] + m[1, 1] - m[2, 2])) / 2, m[0, 2] - m[2, 0])
    z = np.copysign(np.sqrt(max(0, 1 - m[0, 0] - m[1, 1] + m[2, 2])) / 2, m[1, 0] - m[0, 1])
    return np.array([w, x, y, z])


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--ply", required=True)
    ap.add_argument("--transform", required=True)
    ap.add_argument("--ground", required=True, help="the ground picture (npz: rgb, origin, cell), in the square's frame")
    ap.add_argument("--out", required=True)
    ap.add_argument("--near", default="-11,9", help="page x,z of the viewpoint; the ground is finest round it")
    ap.add_argument("--steps", default="9:0.07,18:0.14,40:0.28,999:0.5")
    ap.add_argument("--height", type=float, default=0.0, help="the ground's page y")
    ap.add_argument("--tone", default="1,1,1", help="factors on the paving's red, green, blue")
    ap.add_argument("--spread", type=float, default=0.5, help="a ground splat's radius as a share of its cell")
    ap.add_argument("--statue-r", type=float, default=6.8)
    ap.add_argument("--tree-r", type=float, default=5.4)
    args = ap.parse_args()

    with open(args.transform, encoding="utf-8") as f:
        T = json.load(f)
    R, t, scale = np.array(T["rotation"]), np.array(T["translation"]), T["scale"]
    s = read_ply(args.ply)
    page = scale * s["means"].astype(np.float64) @ R.T + t
    size = np.exp(s["scales"]).max(1) * scale
    go = standing(page, size, args.statue_r, args.tree_r)

    paving = Paving(args.ground)
    near = to_square(*[np.array(float(v)) for v in args.near.split(",")])
    steps = [tuple(float(v) for v in p.split(":")) for p in args.steps.split(",")]
    a, b, g = ground_points(paving, near, steps)
    rgb = np.zeros((len(a), 3), np.float32)
    for step in np.unique(g):
        m = g == step
        rgb[m] = paving.colour(a[m], b[m], step)
    # a coarse layer 2 cm lower closes the gaps between the fine flat splats
    ua, ub, ug = ground_points(paving, near, [(999.0, 0.6)])
    urgb = paving.colour(ua, ub, 0.6)
    x, z = to_page_xz(np.concatenate([a, ua]), np.concatenate([b, ub]))
    pos = np.stack([x, np.r_[np.full(len(a), args.height), np.full(len(ua), args.height - 0.02)], z], 1)
    g = np.r_[g * args.spread, ug * 0.62]
    sizes = np.stack([g, np.full(len(g), 0.006), g], 1)
    rgb = np.concatenate([rgb, urgb])
    rng = np.random.default_rng(0)
    col = np.clip(0.5 + 0.28209479 * s["sh0"].reshape(-1, 3), 0, 1)
    spos, srgb, ssize = steps_of_stairs(page[~go], col[~go], rng)
    kpos, krgb, ksize = sky()
    pos, rgb, sizes = np.concatenate([pos, spos, kpos]), np.concatenate([rgb, srgb, krgb]), np.concatenate([sizes, ssize, ksize])
    rgb = np.clip(rgb * np.array([float(v) for v in args.tone.split(",")]), 0, 1)
    c, si = np.cos(TURN), np.sin(TURN)
    axes = np.array([[c, 0, si], [0, 1, 0], [-si, 0, c]])  # columns: a, up, b in page axes
    q = quat_from_matrix(R.T @ axes)
    n = len(pos)
    add = {"means": ((pos - t) @ R / scale), "quats": np.repeat(q[None], n, 0), "scales": np.log(sizes / scale),
           "opacities": np.full(n, 6.0), "sh0": rgb_to_sh0(rgb), "shN": None}
    ci, cpos = copies(page, go, rng)
    out = {}
    for k, v in s.items():
        kept = v[~go]
        new = np.zeros((n,) + v.shape[1:], v.dtype) if add.get(k) is None else np.asarray(add[k], v.dtype).reshape((n,) + v.shape[1:])
        again = v[ci].copy()
        if k == "means":
            again = np.asarray((cpos - t) @ R / scale, v.dtype)
        out[k] = np.concatenate([kept, again, new])
    write_ply(args.out, out)
    print(json.dumps({"in": len(go), "removed": int(go.sum()), "repeated": len(ci), "ground": n, "out": len(out["means"])}))


if __name__ == "__main__":
    main()
