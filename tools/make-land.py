"""Builds assets/js/land.js (simplified world coastline) from Natural Earth 50m land (world-atlas TopoJSON).
Usage: python -I tools/make-land.py land-50m.json assets/js/land.js
Each ring is stored as [lon0,lat0,dx,dy,dx,dy...] in 1/20 degree integer units."""
import json, sys, math
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src))
sx, sy = d['transform']['scale']; tx, ty = d['transform']['translate']
arcs = []
for a in d['arcs']:
    x = y = 0; pts = []
    for dx, dy in a:
        x += dx; y += dy
        pts.append((x * sx + tx, y * sy + ty))
    arcs.append(pts)
def arc(i):
    return arcs[i] if i >= 0 else arcs[~i][::-1]
def ring(idx):
    r = []
    for i in idx:
        p = arc(i)
        r.extend(p if not r else p[1:])
    return r
def dp(pts, eps):
    return [pts[i] for i in dpi(pts, eps)]
def dpi(pts, eps):
    if len(pts) < 3: return list(range(len(pts)))
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    st = [(0, len(pts) - 1)]
    while st:
        a, b = st.pop()
        ax, ay = pts[a]; bx, by = pts[b]
        dx, dy = bx - ax, by - ay; L = math.hypot(dx, dy) or 1e-9
        m, mi = 0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            dist = abs(dy * (px - ax) - dx * (py - ay)) / L
            if dist > m: m, mi = dist, i
        if m > eps and mi > 0:
            keep[mi] = True; st.append((a, mi)); st.append((mi, b))
    return [i for i, k in enumerate(keep) if k]
def area(r):
    return abs(sum(r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1] for i in range(len(r) - 1))) / 2
# fine detail only where we zoom in close: Hong Kong and Vancouver
BOXES = [(113.4, 21.9, 114.8, 22.8), (-124.2, 48.6, -122.2, 49.7)]
def refine(pts, eps):
    coarse = set(dpi(pts, eps)); fine = set(dpi(pts, 0.006))
    inside = lambda p: any(bx0 <= p[0] <= bx1 and by0 <= p[1] <= by1 for bx0, by0, bx1, by1 in BOXES)
    keep = [i for i, p in enumerate(pts) if i in (0, len(pts) - 1) or (i in fine if inside(p) else i in coarse)]
    return [pts[i] for i in keep]
polys = []
for g in d['objects']['land']['geometries']:
    gs = g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']]
    for poly in gs:
        for k, idx in enumerate(poly):  # k>0 are holes (lakes); even-odd fill handles them
            r = ring(idx)
            lat = [p[1] for p in r]
            if max(lat) < -60: continue
            ar = area(r)
            near = any(bx0 < max(p[0] for p in r) and bx1 > min(p[0] for p in r) and by0 < max(p[1] for p in r) and by1 > min(p[1] for p in r) for bx0, by0, bx1, by1 in BOXES)
            if ar < (0.0003 if near else 0.012): continue  # tiny islets
            eps = 0.03 if ar < 5 else 0.05
            h = len(r) // 2
            polys.append(refine(r[:h + 1], eps)[:-1] + refine(r[h:], eps))
rings = []
for r in polys:
    if len(r) < 4: continue
    q = [(round(x * 20), round(y * 20)) for x, y in r]
    flat = [q[0][0], q[0][1]]
    px, py = q[0]
    for x, y in q[1:]:
        if (x, y) == (px, py): continue
        flat += [x - px, y - py]; px, py = x, y
    rings.append(flat)
js = 'window.LAND=' + json.dumps(rings, separators=(',', ':')) + ';'
open(out, 'w').write(js)
print(len(rings), 'rings', len(js) // 1024, 'KB')
