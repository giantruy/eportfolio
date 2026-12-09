import math, random
random.seed(5)
G=['#2f5a2b','#3d6838','#4f7d45','#62914f','#78a45f']
def leaf(x,y,ang,l,w,col):
    # pointed leaf from (x,y) in direction ang
    c,s=math.cos(ang),math.sin(ang)
    def P(u,v): return (x+u*c-v*s, y+u*s+v*c)
    a=P(l*.3,-w);b=P(l*.75,-w*.8);t=P(l,0);d=P(l*.75,w*.8);e=P(l*.3,w)
    return (f'<path d="M{x:.1f} {y:.1f} C{a[0]:.1f} {a[1]:.1f} {b[0]:.1f} {b[1]:.1f} {t[0]:.1f} {t[1]:.1f} '
            f'C{d[0]:.1f} {d[1]:.1f} {e[0]:.1f} {e[1]:.1f} {x:.1f} {y:.1f}Z" fill="{col}" stroke="#1d3a1a" stroke-opacity=".5" stroke-width="1.2"/>'
            f'<path d="M{x:.1f} {y:.1f} L{t[0]:.1f} {t[1]:.1f}" stroke="#d9e8b5" stroke-opacity=".45" stroke-width="1.2"/>')
def amp(x): return 11*math.sin(2*math.pi*(x-90)/120)
# vine centreline for top edge
pts=[(x,45+amp(x)) for x in range(90,211,4)]
vine='M'+' L'.join(f'{x} {y:.1f}' for x,y in pts)
edge=f'<path d="{vine}" fill="none" stroke="#5b3f27" stroke-width="7" stroke-linecap="round"/>'
edge+=f'<path d="{vine}" fill="none" stroke="#8a6a44" stroke-width="2" stroke-linecap="round" transform="translate(0,-1.5)"/>'
for i,(x,side) in enumerate([(105,-1),(135,1),(165,-1),(195,1)]):
    y=45+amp(x)
    edge+=leaf(x,y,math.radians(-90*side*-1 if False else (-60 if side<0 else 60))+ (0 if side<0 else 0),36,13,G[i%5])
# corner (top-left), vine from (90,45) curving to (45,90)
corner=('<path d="M90 45 C70 45 45 38 40 62 C36 80 45 90 45 90" fill="none" stroke="#5b3f27" stroke-width="7" stroke-linecap="round"/>'
        '<path d="M90 45 C70 45 45 38 40 62 C36 80 45 90 45 90" fill="none" stroke="#8a6a44" stroke-width="2" stroke-linecap="round" transform="translate(0,-1.5)"/>'
        '<path d="M42 50 C20 46 12 28 24 20 C32 15 40 22 34 28" fill="none" stroke="#4f7d45" stroke-width="3" stroke-linecap="round"/>')
for ang,l,col in [(-2.4,46,G[1]),(-1.7,50,G[3]),(-0.9,44,G[2]),(-3.0,40,G[4]),(-2.0,36,G[0]),(-1.2,34,G[4])]:
    corner+=leaf(42,50,ang,l,16,col)
corner+=leaf(60,45,-0.35,32,12,G[2])+leaf(44,76,2.2,30,11,G[3])
body=[]
# top edge + 3 rotations; corner + 3 rotations
for r in range(4):
    body.append(f'<g transform="rotate({r*90} 150 150)">{edge}{corner}</g>')
svg=f'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">{"".join(body)}</svg>'
open('assets/img/vine-frame.svg','w').write(svg)
print(len(svg))
