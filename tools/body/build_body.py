"""Builds the anatomical body figure: preview PNG + src/lib/bodyShapes.ts.
Shapes are authored as point lists (left half of the body as seen by the viewer),
smoothed with a closed Catmull-Rom spline, and mirrored about x=100."""
import json, sys
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.path import Path as MPath
from matplotlib.patches import PathPatch

CX = 100.0
W, H = 200, 410

def spline(pts, k=1.0, closed=True):
    P = [np.array(p, float) for p in pts]
    n = len(P)
    segs = []
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        p0 = P[(i - 1) % n] if closed or i > 0 else P[i]
        p1 = P[i]
        p2 = P[(i + 1) % n]
        p3 = P[(i + 2) % n] if closed or i + 2 < n else P[(i + 1) % n]
        c1 = p1 + (p2 - p0) / 6.0 * k
        c2 = p2 - (p3 - p1) / 6.0 * k
        segs.append((p1, c1, c2, p2))
    return segs

def f(v):
    s = f"{v:.1f}"
    return s[:-2] if s.endswith('.0') else s

def to_d(segs, closed=True):
    d = f"M{f(segs[0][0][0])} {f(segs[0][0][1])}"
    for _, c1, c2, p2 in segs:
        d += f"C{f(c1[0])} {f(c1[1])} {f(c2[0])} {f(c2[1])} {f(p2[0])} {f(p2[1])}"
    return d + ("Z" if closed else "")

def to_mpl(segs, closed=True):
    verts = [tuple(segs[0][0])]
    codes = [MPath.MOVETO]
    for _, c1, c2, p2 in segs:
        verts += [tuple(c1), tuple(c2), tuple(p2)]
        codes += [MPath.CURVE4] * 3
    if closed:
        verts.append(verts[0]); codes.append(MPath.CLOSEPOLY)
    return MPath(verts, codes)

def mirror(pts):
    return [(2 * CX - x, y) for x, y in pts]

class View:
    def __init__(self):
        self.items = []  # dict(kind, m, segs, closed)
    def add(self, kind, m, pts, mir=True, k=1.0, closed=True):
        sets = [pts] + ([mirror(pts)] if mir else [])
        for p in sets:
            self.items.append(dict(kind=kind, m=m, segs=spline(p, k, closed), closed=closed))
    def rect(self, m, x, y, w, h, r, mir=True, kind='muscle'):
        def mk(x0):
            segs = []
            return x0
        pts = []
        # rounded rect as spline control points (corner-biased)
        c = r * 0.6
        pts = [(x + r, y), (x + w - r, y), (x + w - c * 0.3, y + c * 0.3), (x + w, y + r), (x + w, y + h - r),
               (x + w - c * 0.3, y + h - c * 0.3), (x + w - r, y + h), (x + r, y + h), (x + c * 0.3, y + h - c * 0.3),
               (x, y + h - r), (x, y + r), (x + c * 0.3, y + c * 0.3)]
        self.add(kind, m, pts, mir, k=0.9)

front, back = View(), View()
EXEC = open(sys.argv[1]).read() if len(sys.argv) > 1 else ''
exec(open('shapes.py').read())

# ---------------------------------------------------------------- preview
BG = '#1c1c1e'; BASE = '#29292c'; MUS = '#3c3c40'
LEVEL = ['#3c3c40', '#2F5D3F', '#2E7D4A', '#2FA35A', '#34D058']

def preview(path, colors=None, selected=None, scale=2.2):
    colors = colors or {}
    fig, axes = plt.subplots(1, 2, figsize=(2 * W * scale / 100, H * scale / 100), dpi=100)
    fig.patch.set_facecolor(BG)
    for ax, view in zip(axes, (front, back)):
        ax.set_xlim(0, W); ax.set_ylim(H, 0); ax.set_aspect('equal'); ax.axis('off')
        ax.set_facecolor(BG)
        def draw(it, sel=False):
            if it['kind'] == 'line':
                return
            p = to_mpl(it['segs'], it['closed'])
            if it['kind'] == 'base':
                col, ec = BASE, BASE
            elif it['kind'] == 'detail':
                col, ec = '#333336', BG
            else:
                col, ec = colors.get(it['m'], MUS), BG
            if sel:
                ax.add_patch(PathPatch(p, fc='none', ec='white', lw=3.2 * scale / 1.0, joinstyle='round'))
            ax.add_patch(PathPatch(p, fc=col, ec=ec, lw=0.9 * scale / 1.0, joinstyle='round'))
        for it in view.items:  # silhouette = every shape dilated
            if it['kind'] in ('muscle', 'detail'):
                ax.add_patch(PathPatch(to_mpl(it['segs'], it['closed']), fc=BASE, ec=BASE, lw=3.6 * scale, joinstyle='round'))
        for it in view.items:
            if it['kind'] == 'detail':
                draw(it)
        for it in view.items:
            if it['kind'] == 'muscle' and it['m'] != selected:
                draw(it)
        for it in view.items:
            if it['kind'] == 'muscle' and it['m'] == selected:
                draw(it, True)
        for it in view.items:
            if it['kind'] == 'line':
                p = to_mpl(it['segs'], False)
                ax.add_patch(PathPatch(p, fc='none', ec=BASE, lw=2.4 * scale, capstyle='round'))
    plt.subplots_adjust(0, 0, 1, 1, 0.0, 0)
    fig.savefig(path, facecolor=BG)
    plt.close(fig)

if __name__ == '__main__':
    preview('preview_plain.png', selected=None)
    cols = {'Chest': LEVEL[3], 'Quads': LEVEL[2], 'Lats': LEVEL[4], 'Biceps': LEVEL[1], 'Glutes': LEVEL[3], 'Hamstrings': LEVEL[1], 'Shoulders': LEVEL[2]}
    preview('preview_color.png', cols, selected='Chest')
    json.dump({n: [dict(kind=i['kind'], m=i['m'], d=to_d(i['segs'], i['closed'])) for i in v.items]
               for n, v in (('front', front), ('back', back))}, open('shapes.json', 'w'))
    print('ok', len(front.items), len(back.items))
