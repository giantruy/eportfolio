"""Run inside Blender:  blender -b "green solution.blend" --python blender-model.py -- <out_dir> [tri_budget]
Reads the real scene (materials + image textures), collapses it with per-object vertex clustering (numpy) and writes
city.bin / city.json: Uint16 positions, Uint8 sRGB colour per vertex (material colour x average texture colour), indices."""
import bpy, sys, json, math, os, time
import numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]; BUDGET = int(argv[1]) if len(argv) > 1 else 90000
os.makedirs(OUT, exist_ok=True)
t0 = time.time()

# ---- material -> linear rgb
img_cache = {}
def img_avg(img):
    if img is None: return None
    if img.name in img_cache: return img_cache[img.name]
    res = None
    try:
        if img.size[0] and img.size[1]:
            c = img.copy(); c.scale(16, 16)
            a = np.array(c.pixels[:], dtype=np.float32).reshape(-1, 4)
            m = a[:, 3] > .15
            if m.any(): res = a[m, :3].mean(axis=0)
            bpy.data.images.remove(c)
    except Exception as e:
        print('img fail', img.name, e)
    img_cache[img.name] = res
    return res

def find_image(sock, depth=0):
    if depth > 6 or not sock.is_linked: return None
    n = sock.links[0].from_node
    if n.type == 'TEX_IMAGE': return n.image
    for i in n.inputs:
        r = find_image(i, depth + 1)
        if r is not None: return r
    return None

mat_cache = {}
def mat_rgb(m):
    if m is None: return np.array([.6, .6, .6], np.float32)
    if m.name in mat_cache: return mat_cache[m.name]
    base = np.array(m.diffuse_color[:3], np.float32); tex = None
    if m.use_nodes and m.node_tree:
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                bc = n.inputs['Base Color']
                if bc.is_linked:
                    tex = img_avg(find_image(bc))
                    base = np.array([1, 1, 1], np.float32)
                else: base = np.array(bc.default_value[:3], np.float32)
                break
        else:
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image: tex = img_avg(n.image); base = np.array([1, 1, 1], np.float32); break
    c = base * tex if tex is not None else base
    mat_cache[m.name] = np.clip(c, 0, 1).astype(np.float32)
    return mat_cache[m.name]

# ---- gather world-space triangles
dg = bpy.context.evaluated_depsgraph_get()
objs = []   # (evaluated object, world matrix) incl. collection instances / geometry-nodes instances
for inst in dg.object_instances:
    oe = inst.object
    if oe.type not in ('MESH', 'CURVE', 'SURFACE', 'FONT'): continue
    if not inst.show_self or oe.hide_viewport: continue
    objs.append((oe, np.array(inst.matrix_world, np.float64)))
print('objects', len(objs), '%.0fs' % (time.time() - t0))

P_all = []; T_all = []; C_all = []; off = 0
EXT = None
def process(oe, W, cell_min, min_diag, K):
    global off
    try: me = oe.to_mesh()
    except Exception: return None
    if me is None or len(me.polygons) == 0:
        oe.to_mesh_clear(); return None
    me.calc_loop_triangles()
    nv = len(me.vertices); nt = len(me.loop_triangles)
    if nt == 0: oe.to_mesh_clear(); return None
    co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    wc = (co @ W[:3, :3].T + W[:3, 3]).astype(np.float32)
    tv = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('vertices', tv); tv = tv.reshape(-1, 3)
    tp = np.empty(nt, np.int32); me.loop_triangles.foreach_get('polygon_index', tp)
    pm = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', pm)
    tm = pm[tp]
    slots = [mat_rgb(s.material) for s in oe.material_slots] or [mat_rgb(None)]
    slots = np.array(slots, np.float32)
    tm = np.clip(tm, 0, len(slots) - 1)
    lo = wc.min(0); hi = wc.max(0); diag = float(np.linalg.norm(hi - lo))
    oe.to_mesh_clear()
    if diag < min_diag: return None
    # Blender Z-up -> Y-up
    wc = np.stack([wc[:, 0], wc[:, 2], -wc[:, 1]], 1)
    cell = max(cell_min, diag / K)
    corners = wc[tv.reshape(-1)]                     # (nt*3,3)
    ijk = np.floor(corners / cell).astype(np.int64)
    ijk -= ijk.min(0)
    mm = np.repeat(tm, 3).astype(np.int64)
    a, b = int(ijk[:, 0].max()) + 1, int(ijk[:, 1].max()) + 1
    c = int(ijk[:, 2].max()) + 1
    key = ((ijk[:, 0] * b + ijk[:, 1]) * c + ijk[:, 2]) * len(slots) + mm
    uk, first, inv = np.unique(key, return_index=True, return_inverse=True)
    pos = corners[first]; col = slots[mm[first]]
    idx = inv.reshape(-1, 3)
    ok = (idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])
    idx = idx[ok]
    if len(idx) == 0: return None
    _, keep = np.unique(np.sort(idx, axis=1), axis=0, return_index=True)   # drop duplicate triangles, keep winding
    idx = idx[np.sort(keep)]
    # compact vertices actually used
    used, inv2 = np.unique(idx.reshape(-1), return_inverse=True)
    return pos[used], col[used], inv2.reshape(-1, 3)

# scene extent for thresholds
allmin = np.array([1e30] * 3); allmax = np.array([-1e30] * 3)
for ob, W in objs:
    bb = np.array([(W @ np.array([*c, 1.0]))[:3] for c in ob.bound_box])
    allmin = np.minimum(allmin, bb.min(0)); allmax = np.maximum(allmax, bb.max(0))
ext = float((allmax - allmin).max()); print('extent', ext)

cell_min = ext / 420.0; min_diag = ext / 160.0; K = 14
for attempt in range(7):
    P = []; T = []; C = []; off = 0
    for ob, W in objs:
        r = process(ob, W, cell_min, min_diag, K)
        if r is None: continue
        p, c, t = r
        P.append(p); C.append(c); T.append(t + off); off += len(p)
    tris = sum(len(t) for t in T)
    print('attempt', attempt, 'cell_min %.3f min_diag %.2f K %d' % (cell_min, min_diag, K), 'verts', off, 'tris', tris, '%.0fs' % (time.time() - t0))
    if tris <= BUDGET: break
    cell_min *= 1.35; min_diag *= 1.25; K = max(5, K - 1)

P = np.concatenate(P); C = np.concatenate(C); T = np.concatenate(T).astype(np.int64)
lo = P.min(0); hi = P.max(0)
q = np.round((P - lo) / np.maximum(hi - lo, 1e-9) * 65535).astype('<u2')
rgb = (np.clip(C, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)       # linear -> sRGB bytes
wide = len(P) > 65535
ia = T.astype('<u4' if wide else '<u2')
body = q.tobytes() + rgb.tobytes()
pad = (4 - len(body) % 4) % 4
with open(os.path.join(OUT, 'city.bin'), 'wb') as f:
    f.write(body); f.write(b'\0' * pad); f.write(ia.tobytes())
meta = {'verts': int(len(P)), 'tris': int(len(T)), 'min': lo.tolist(), 'max': hi.tolist(), 'wide': bool(wide), 'pad': pad, 'rgb': True}
json.dump(meta, open(os.path.join(OUT, 'city.json'), 'w'))
print(meta, os.path.getsize(os.path.join(OUT, 'city.bin')), 'bytes', '%.0fs' % (time.time() - t0))
