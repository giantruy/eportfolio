"""Generates the hand-sketched background diagrams in assets/img/sk-*.svg (static, no animation)."""
import math, random, os
INK='#1f3a5f'; RUST='#b4553a'
OUT=os.path.join(os.path.dirname(__file__),'..','assets','img')
R=random.Random(4)
def j(v=1.4): return R.uniform(-v,v)
def pl(pts,col=INK,w=1.6,jit=1.3,close=False,fill='none'):
    out=''
    for k in range(2):
        P=list(pts)+([pts[0]] if close else [])
        d=''
        for i,(x,y) in enumerate(P):
            if i==0: d+=f'M{x+j(jit):.1f} {y+j(jit):.1f}'
            else:
                px,py=P[i-1]; mx,my=(px+x)/2+j(jit*1.4),(py+y)/2+j(jit*1.4)
                d+=f'Q{mx:.1f} {my:.1f} {x+j(jit):.1f} {y+j(jit):.1f}'
        out+=f'<path d="{d}" stroke="{col}" stroke-width="{w if k==0 else w*.6}" fill="{fill if k==0 else "none"}" />'
    return out
def line(a,b,**k): return pl([a,b],**k)
def rect(x,y,rw,rh,**k): return pl([(x,y),(x+rw,y),(x+rw,y+rh),(x,y+rh)],close=True,**k)
def circ(cx,cy,r,col=INK,w=1.6,a0=0,a1=360):
    n=max(8,int(abs(a1-a0)/12)); return pl([(cx+r*math.cos(math.radians(a0+(a1-a0)*i/n)),cy+r*math.sin(math.radians(a0+(a1-a0)*i/n))) for i in range(n+1)],col=col,w=w,jit=r*.02+.5)
def txt(x,y,s,size=15,col=RUST,anchor='start',rot=0):
    return f'<text x="{x}" y="{y}" font-size="{size}" fill="{col}" stroke="none" font-style="italic" font-family="Georgia,serif" text-anchor="{anchor}" transform="rotate({rot} {x} {y})">{s}</text>'
def dim(a,b,label,off=14):
    (x1,y1),(x2,y2)=a,b; return line((x1,y1-off),(x2,y2-off),col=RUST,w=1.1)+line((x1,y1-off-5),(x1,y1+4),col=RUST,w=1)+line((x2,y2-off-5),(x2,y2+4),col=RUST,w=1)+txt((x1+x2)/2,y1-off-5,label,13,anchor='middle')
def gear(cx,cy,r,teeth,rot=0):
    pts=[]
    for i in range(teeth*4):
        a=math.radians(rot+i*90/teeth); rr=r*(1.18 if i%4 in(1,2) else 1)
        pts.append((cx+rr*math.cos(a),cy+rr*math.sin(a)))
    return pl(pts,close=True,jit=.8)+circ(cx,cy,r*.35)+circ(cx,cy,r*.1)+line((cx-r*.9,cy),(cx+r*.9,cy),col=RUST,w=.9)+line((cx,cy-r*.9),(cx,cy+r*.9),col=RUST,w=.9)
def iso(x,y,s):
    dx,dy=s*.87,s*.5
    top=[(x,y),(x+dx,y+dy),(x,y+2*dy),(x-dx,y+dy)]
    L=[(x-dx,y+dy),(x,y+2*dy),(x,y+2*dy+s),(x-dx,y+dy+s)]
    Rr=[(x+dx,y+dy),(x,y+2*dy),(x,y+2*dy+s),(x+dx,y+dy+s)]
    return pl(top,close=True)+pl(L,close=True)+pl(Rr,close=True)
def wrap(body,w=600,h=450):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" fill="none" stroke-linecap="round" stroke-linejoin="round">{body}</svg>'
def save(n,b,w=600,h=450): open(os.path.join(OUT,f'sk-{n}.svg'),'w',encoding='utf8').write(wrap(b,w,h))

# gears
save('gears',gear(220,230,80,12)+gear(395,155,52,8,10)+gear(430,300,40,7,5)+txt(230,380,'ratio 3 : 2',18)+dim((140,330),(300,330),'Ø160',-6)+line((395,215),(430,260),col=RUST,w=1))
# circuit: op-amp + resistors
res=lambda x,y,n=6,L=90:pl([(x,y)]+[(x+L*(i+.5)/n,y+(8 if i%2 else -8)) for i in range(n)]+[(x+L,y)])
save('circuit',
 pl([(60,160),(140,160)])+res(140,160)+pl([(230,160),(280,160),(280,200),(330,200)])+
 pl([(330,150),(330,250),(430,200)],close=True)+txt(342,205,'+',16)+txt(342,170,'–',16)+
 pl([(430,200),(520,200)])+pl([(60,240),(330,240)])+pl([(280,160),(280,100),(480,100),(480,200)])+res(280,100,6,0.001)[:0]+
 pl([(200,240),(200,300)])+pl([(180,300),(220,300)])+pl([(188,310),(212,310)])+pl([(195,320),(205,320)])+
 circ(60,160,5)+circ(520,200,5)+txt(90,140,'R1 10k',15)+txt(380,320,'gain = 1 + R2/R1',16)+txt(380,90,'R2',15)+txt(60,220,'Vin',16,INK))
# cube / CAD
save('cube',iso(300,90,120)+line((300,90+2*60),(300,90+2*60+120),col=RUST,w=1.2)+dim((178,305),(300,330),'120',-26)+
 circ(300,150,34,col=RUST,w=1.2)+line((300,60),(300,350),col=RUST,w=.8)+txt(420,360,'iso view · 1:2',16)+pl([(80,380),(180,380),(180,330),(80,330)],close=True,w=1.2)+txt(90,360,'top',14))
# network of machines
nodes=[(300,120),(130,230),(470,230),(210,370),(400,370)]
b=''
for a,c in [(0,1),(0,2),(1,3),(2,4),(3,4),(0,3),(0,4)]: b+=line(nodes[a],nodes[c],w=1.2,col=INK)
for i,(x,y) in enumerate(nodes):
    b+=rect(x-34,y-22,68,40,jit=1.1)+line((x-44,y+24),(x+44,y+24),w=1.2)+txt(x,y+4,'node %d'%i if i else 'router',13,anchor='middle')
b+=txt(300,70,'one model, many old laptops',17,anchor='middle')
save('network',b)
# pcb
tr=pl([(70,120),(200,120),(240,160),(240,260)],col=RUST,w=1.3)+pl([(70,170),(180,170),(210,200),(210,300),(330,300)],col=RUST,w=1.3)+pl([(380,120),(520,120),(520,300)],col=RUST,w=1.3)
pads=''.join(circ(x,y,6) for x,y in [(70,120),(70,170),(240,260),(330,300),(380,120),(520,300),(520,160)])
save('pcb',rect(150,230,110,70)+''.join(line((150+i*22,230),(150+i*22,218)) for i in range(1,5))+''.join(line((150+i*22,300),(150+i*22,312)) for i in range(1,5))+txt(205,272,'U1',16,anchor='middle')+tr+pads+rect(380,200,70,40)+txt(415,225,'USB-C',13,anchor='middle')+circ(560,60,18,w=1.2)+txt(60,400,'4-layer · 1.6 mm · FR4',16)+dim((70,350),(520,350),'94 mm',-10))
# rugby ball + play diagram
ball=[(300+190*math.cos(math.radians(t)),230+105*math.sin(math.radians(t))) for t in range(0,361,15)]
play=pl(ball,close=True,w=1.8)+pl([(300-190,230),(300+190,230)],col=RUST,w=1.1)+''.join(line((300+k*34,152),(300+k*34,308),w=1.2) for k in range(-3,4))+pl([(180,230),(150,215),(150,245)],w=1.2,close=True)
arrows=''.join(circ(x,y,9,col=RUST,w=1.2)+txt(x,y+5,'X' if i%2 else 'O',12,col=RUST,anchor='middle') for i,(x,y) in enumerate([(120,380),(200,350),(280,390),(360,350),(440,380)]))
save('ball',play+arrows+pl([(120,380),(200,350),(280,390),(360,350),(440,380)],col=RUST,w=1,jit=2)+txt(60,60,'phase play · attack shape',18))
# plane / flight arc
arc=[(60+480*t/20,330-260*math.sin(math.pi*t/20)) for t in range(21)]
pln=pl([(0,0),(34,-8),(28,0),(34,8)],close=True,w=1.4)+pl([(10,0),(-6,-26),(-12,-26),(0,0),(-12,26),(-6,26),(10,0)],close=True,w=1.4)
save('plane',pl(arc,col=RUST,w=1.3,jit=1.8)+f'<g transform="translate(300 90) rotate(2) scale(1.4)">{pln}</g>'+circ(60,330,8)+circ(540,330,8)+txt(60,360,'HKG',17,INK,'middle')+txt(540,360,'YVR',17,INK,'middle')+txt(300,60,'great-circle · 10 h 40',16,anchor='middle')+''.join(circ(100+i*80,420,3) for i in range(6)))
# container / docker boxes on a pi
b=rect(90,300,420,80)+''.join(circ(x,y,4) for x,y in [(105,315),(495,315),(105,365),(495,365)])+rect(130,320,50,30)+rect(200,320,50,30)+line((280,330),(480,330),w=1)+txt(300,360,'Raspberry Pi 5',15)
for i,(x,y,lbl) in enumerate([(120,200,'web'),(260,200,'db'),(400,200,'ssh')]): b+=rect(x,y,110,70)+line((x,y+22),(x+110,y+22),w=1)+txt(x+55,y+46,lbl,16,anchor='middle')+line((x+55,y+70),(x+55,300),col=RUST,w=1.1)
b+=txt(300,150,'targets in containers',17,anchor='middle')+pl([(210,170),(300,140),(390,170)],col=RUST,w=1,jit=2)
save('docker',b)
# keycaps
b=''
for i,(x,y) in enumerate([(280,120),(160,230),(280,230),(400,230),(280,340)]): b+=rect(x-45,y-45,90,90,jit=1.6)+rect(x-32,y-32,64,64,jit=1.2,w=1.2)+txt(x,y+5,'F%d'%(13+i),16,anchor='middle')
b+=dim((235,75),(325,75),'19 mm',-6)+txt(430,350,'5 key · hot-swap',16)+pl([(70,60),(520,60),(520,400),(70,400)],close=True,w=1.1,col=RUST)
save('keys',b)
# voxel blocks
b=''
for (x,y) in [(300,110),(404,170),(196,170),(300,230)]: b+=iso(x,y,60)
b+=iso(300,290,60)+txt(80,360,'16 × 16 × 16',16)+line((90,330),(190,330),col=RUST,w=1.1)+txt(430,380,'fabric.mod.json',15)
save('blocks',b)
# compass + ruler (experience / ambitions)
b=circ(300,210,110)+circ(300,210,100,w=1)+''.join(line((300+88*math.cos(math.radians(a)),210+88*math.sin(math.radians(a))),(300+110*math.cos(math.radians(a)),210+110*math.sin(math.radians(a))),w=1.1) for a in range(0,360,15))
b+=pl([(300,210),(300,120)],col=RUST,w=1.6)+pl([(300,210),(370,255)],w=1.4)+circ(300,210,6)+txt(300,95,'N',20,anchor='middle')
b+=pl([(80,370),(520,370),(520,395),(80,395)],close=True,w=1.4)+''.join(line((80+i*22,370),(80+i*22,382 if i%2 else 388),w=1.1) for i in range(21))
save('compass',b)
print('ok')

# green copies (sk-*-g.svg) for the project page's natural theme
import glob
for f in glob.glob(os.path.join(OUT,'sk-*.svg')):
    if f.endswith('-g.svg'): continue
    t=open(f,encoding='utf8').read().replace(INK,'#2b4a30')
    open(f[:-4]+'-g.svg','w',encoding='utf8').write(t)
