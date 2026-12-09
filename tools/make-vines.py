"""Clean flat vine SVGs for the project page: a long edge vine (L/R) and a short hanging vine for card corners.
usage: python make-vines.py  -> assets/img/vine-edge.svg, vine-edge-r.svg, vine-hang.svg"""
import math, os, random
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'img')
STEM = '#3d6a3a'; LEAF = ['#5f9448', '#7bab5c', '#4c8040']; FLOWER = ['#f1b3c0', '#f8e6c4', '#e9a0b4']; EYE = '#e0a93d'

def leaf(x, y, ang, size, fill):
    # simple pointed leaf, base at (x,y)
    s = size
    d = f'M0 0 C{.25*s:.1f} {-.34*s:.1f} {.75*s:.1f} {-.34*s:.1f} {s:.1f} 0 C{.75*s:.1f} {.34*s:.1f} {.25*s:.1f} {.34*s:.1f} 0 0Z'
    return f'<path transform="translate({x:.1f} {y:.1f}) rotate({ang:.1f})" d="{d}" fill="{fill}"/>'

def flower(x, y, r, col):
    p = ''.join(f'<circle cx="{x+math.cos(a)*r*1.05:.1f}" cy="{y+math.sin(a)*r*1.05:.1f}" r="{r*.72:.1f}" fill="{col}"/>'
                for a in [k * 2 * math.pi / 5 - math.pi / 2 for k in range(5)])
    return p + f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r*.5:.1f}" fill="{EYE}"/>'

def vine(W, H, cx, amp, period, step, flowers_at, seed, lw, leafsz, start_y=0):
    rnd = random.Random(seed)
    f = lambda y: cx + amp * math.sin(y / period * 2 * math.pi) + 0.35 * amp * math.sin(y / period * 5.1)
    ys = [start_y + i * 20 for i in range(int((H - start_y) / 20) + 1)]
    pts = [(f(y), y) for y in ys]
    d = f'M{pts[0][0]:.1f} {pts[0][1]:.1f}'
    for i in range(1, len(pts) - 1):
        mx, my = (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2
        d += f' Q{pts[i][0]:.1f} {pts[i][1]:.1f} {mx:.1f} {my:.1f}'
    body = [f'<path d="{d}" fill="none" stroke="{STEM}" stroke-width="{lw}" stroke-linecap="round"/>']
    side = 1; y = start_y + step * .6; k = 0
    while y < H - 14:
        x = f(y); tx = f(y + 2) - f(y - 2); ang0 = math.degrees(math.atan2(4, tx))      # tangent heading (down)
        ang = ang0 + side * rnd.uniform(48, 70)
        sz = leafsz * rnd.uniform(.8, 1.15) * (1 - .35 * y / H)
        body.append(leaf(x, y, ang, sz, LEAF[k % 3]))
        if any(abs(y - fy) < step * .55 for fy in flowers_at):                          # flower on a short stalk the other side
            a2 = math.radians(ang0 - side * 62); L = leafsz * .75
            fx, fy_ = x + math.cos(a2) * L, y + math.sin(a2) * L
            body.append(f'<path d="M{x:.1f} {y:.1f} L{fx:.1f} {fy_:.1f}" stroke="{STEM}" stroke-width="{lw*.6:.1f}" stroke-linecap="round"/>')
            body.append(flower(fx, fy_, leafsz * .2, FLOWER[k % 3]))
        side *= -1; y += step * rnd.uniform(.85, 1.15); k += 1
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">' + ''.join(body) + '</svg>'

def save(name, svg):
    open(os.path.join(OUT, name), 'w', encoding='utf8').write(svg); print(name, len(svg))

edge = vine(130, 1000, 44, 16, 340, 58, [180, 400, 640, 880], 7, 3.6, 30, start_y=0)
save('vine-edge.svg', edge)
hang = vine(120, 380, 34, 9, 190, 44, [110, 230, 330], 3, 3, 26, start_y=0)
save('vine-hang.svg', hang)
