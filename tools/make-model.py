"""Turn the Blender OBJ (3.6M verts) into a tiny background model for the project page.
Streams the file, drops small props, collapses vertices on a per-object grid (vertex clustering),
and writes assets/model/city.bin (+ city.json): Uint16 positions, Uint8 class per vertex, Uint16/32 indices.
usage: python make-model.py <obj> <mtl> [tri_budget]"""
import sys, re, json, math, struct, os, time
from array import array
obj, mtl = sys.argv[1], sys.argv[2]
BUDGET = int(sys.argv[3]) if len(sys.argv) > 3 else 90000
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'model')
os.makedirs(OUT, exist_ok=True)
t0 = time.time()

# --- materials -> class: 0 neutral/stone, 1 green/foliage, 2 warm/wood/earth, 3 dark/metal/glass
GREEN = re.compile(r'leaf|leaves|tree|grass|plant|bush|green|moss|shrub|hedge|fern|foliage|lawn|vine', re.I)
cls_of = {}; cur = None; kd = {}; gmap = {}
for line in open(mtl, encoding='utf8', errors='ignore'):
    p = line.split()
    if not p: continue
    if p[0] == 'newmtl': cur = p[1]; kd[cur] = (.6, .6, .6)
    elif p[0] == 'Kd' and cur: kd[cur] = tuple(float(x) for x in p[1:4])
    elif p[0] == 'map_Kd' and cur and GREEN.search(' '.join(p[1:])): gmap[cur] = 1
for m, (r, g, b) in kd.items():
    lum = .3 * r + .6 * g + .1 * b
    if GREEN.search(m) or gmap.get(m) or (g > r * 1.12 and g > b * 1.12): c = 1
    elif lum < .16: c = 3
    elif r > b * 1.25 and r >= g * .95: c = 2
    else: c = 0
    cls_of[m] = c
print('materials', len(cls_of), 'green', sum(1 for v in cls_of.values() if v == 1))

# --- pass 1: bounds over vertices
mn = [1e30] * 3; mx = [-1e30] * 3
with open(obj, encoding='utf8', errors='ignore') as f:
    for line in f:
        if line.startswith('v '):
            _, x, y, z = line.split()[:4]
            for i, v in enumerate((float(x), float(y), float(z))):
                if v < mn[i]: mn[i] = v
                if v > mx[i]: mx[i] = v
ext = max(mx[i] - mn[i] for i in range(3))
print('bounds', mn, mx, 'extent', round(ext, 1), '%.0fs' % (time.time() - t0))

def build(cell_min, min_diag, K):
    V = array('f'); out_pos = []; out_cls = []; out_idx = []
    objs = [];  # (name, vstart, vend, faces[(list,cls)])
    vstart = 0; nv = 0; cur_o = None; cur_faces = []; curm = 0
    def flush(name, v0, v1, faces):
        if not faces: return
        used = {}
        for vs, c in faces:
            for i in vs: used[i] = 1
        lo = [1e30] * 3; hi = [-1e30] * 3
        for i in used:
            b = 3 * i
            for k in range(3):
                v = V[b + k]
                if v < lo[k]: lo[k] = v
                if v > hi[k]: hi[k] = v
        diag = math.sqrt(sum((hi[k] - lo[k]) ** 2 for k in range(3)))
        if diag < min_diag: return
        cell = max(cell_min, diag / K)
        keymap = {}; seen = set()
        for vs, c in faces:
            ids = []
            for i in vs:
                b = 3 * i
                key = (int(V[b] / cell), int(V[b + 1] / cell), int(V[b + 2] / cell), c)
                j = keymap.get(key)
                if j is None:
                    j = len(out_pos); keymap[key] = j
                    out_pos.append((V[b], V[b + 1], V[b + 2])); out_cls.append(c)
                ids.append(j)
            for k in range(1, len(ids) - 1):
                a, b2, c2 = ids[0], ids[k], ids[k + 1]
                if a == b2 or b2 == c2 or a == c2: continue
                t = tuple(sorted((a, b2, c2)))
                if t in seen: continue
                seen.add(t); out_idx.append((a, b2, c2))
    name = None; v0 = 0
    with open(obj, encoding='utf8', errors='ignore') as f:
        for line in f:
            c0 = line[0]
            if c0 == 'v' and line[1] == ' ':
                p = line.split(); V.extend((float(p[1]), float(p[2]), float(p[3]))); nv += 1
            elif c0 == 'f' and line[1] == ' ':
                vs = [int(t.split('/')[0]) - 1 for t in line.split()[1:]]
                cur_faces.append((vs, curm))
            elif c0 == 'u' and line.startswith('usemtl'):
                curm = cls_of.get(line.split(None, 1)[1].strip(), 0)
            elif c0 == 'o' and line[1] == ' ':
                flush(name, v0, nv, cur_faces); cur_faces = []; name = line[2:].strip(); v0 = nv
        flush(name, v0, nv, cur_faces)
    return out_pos, out_cls, out_idx

cell_min = ext / 260.0; min_diag = ext / 90.0; K = 10
for attempt in range(6):
    pos, cls, idx = build(cell_min, min_diag, K)
    print('attempt', attempt, 'cell_min %.3f min_diag %.2f K %d' % (cell_min, min_diag, K), 'verts', len(pos), 'tris', len(idx), '%.0fs' % (time.time() - t0))
    if len(idx) <= BUDGET: break
    cell_min *= 1.35; min_diag *= 1.25; K = max(5, K - 1)

# --- normalise, quantise, write
lo = [min(p[k] for p in pos) for k in range(3)]; hi = [max(p[k] for p in pos) for k in range(3)]
q = array('H')
for p in pos:
    for k in range(3):
        q.append(int(round((p[k] - lo[k]) / (hi[k] - lo[k] or 1) * 65535)))
wide = len(pos) > 65535
ia = array('I' if wide else 'H')
for t in idx: ia.extend(t)
cb = bytes(cls)
base = os.path.join(OUT, 'city')
with open(base + '.bin', 'wb') as f:
    f.write(q.tobytes()); f.write(cb)
    pad = (4 - (f.tell() % 4)) % 4; f.write(b'\0' * pad)
    f.write(ia.tobytes())
meta = {'verts': len(pos), 'tris': len(idx), 'min': lo, 'max': hi, 'wide': wide, 'pad': pad}
json.dump(meta, open(base + '.json', 'w'))
print(meta, os.path.getsize(base + '.bin'), 'bytes', '%.0fs' % (time.time() - t0))
