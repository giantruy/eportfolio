// Heat Lens: thermal (false colour) and render views, with a big lens. Also the chapter rail + progress bar (bottom of file).
(function(){
  var d=document,$=function(s,r){return(r||d).querySelector(s)};
  var S=[['busstop','Green bus stop','Same stop, same sun. A planted roof, trellis walls and shade trees turn a hot slab of concrete into somewhere to wait.'],
   ['park','Green space','The park gains canopy and planting. This is where most of the shade in the model comes from.'],
   ['mall','Green mall','A shaded walkway: the mall frontage loses glare and gains tree cover.'],
   ['walls','Green walls & roofs','Towers and podium roofs get planting. Cooling here depends on the water supply.']];
  var NOTES={
    heat:'False colour for contrast only. Bright, sealed, unshaded surfaces read hot; planting, shade and sky read cool. It is worked out from the render’s pixels, not measured temperature. Blender models light and shadow, not heat.',
    render:'The two Blender renders as they are: same camera, same sun. Nothing is tinted.'};
  var reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root=$('#lens');
  if(root){
    root.innerHTML=
     '<div class="lens-grid"><div class="lens-main">'+
       '<div class="lens-stage" id="ls" tabindex="0" role="img" aria-label="Before and after comparison of the city model. Move the pointer, drag, or use the arrow keys to move the lens that reveals the green city.">'+
         '<canvas class="b"></canvas><div class="heat"></div><canvas class="a"></canvas>'+
         '<div class="lens-ring"><i>With greening</i></div>'+
         '<span class="lens-tag"></span>'+
         '<div class="lens-legend" aria-hidden="true"><span>Cooler</span><b></b><span>Hotter</span></div>'+
         '<div class="lens-busy" aria-hidden="true">Loading…</div>'+
       '</div><p class="lens-note"></p></div>'+
     '<div class="lens-side"><div class="lens-tabs" role="tablist"></div><p class="lens-cap"></p>'+
       '<div class="lens-ctl">'+
         '<div class="seg" role="group" aria-label="View"><button type="button" data-v="render" aria-pressed="true">Render</button><button type="button" data-v="heat" aria-pressed="false">Thermal</button></div>'+
         '<label>Lens size<input id="lr" type="range" min="12" max="60" value="53"></label>'+
         '<button type="button" id="lf" class="pill">Reveal full scene</button>'+
       '</div></div></div>';

    var st=$('#ls'),tabs=$('.lens-tabs',root),cap=$('.lens-cap',root),note=$('.lens-note',root),tag=$('.lens-tag',st),
        CB=$('canvas.b',st),CA=$('canvas.a',st),busy=$('.lens-busy',st),legend=$('.lens-legend b',st);
    var pos={x:.5,y:.5},rad=.525,full=false,mode='render',auto=!reduce,reqId=0,cur=null;

    // ---------- thermal image from the render's pixels ----------
    var AW=600,cache={};
    var STOPS=[[0,[8,4,28]],[.18,[58,15,110]],[.38,[140,41,129]],[.58,[222,73,104]],[.78,[254,159,109]],[1,[252,253,191]]];
    var LUT=new Uint8ClampedArray(256*3);
    (function(){for(var i=0;i<256;i++){var t=i/255,k=1;while(k<STOPS.length-1&&STOPS[k][0]<t)k++;var a=STOPS[k-1],b=STOPS[k],u=(t-a[0])/(b[0]-a[0]);
      for(var c=0;c<3;c++)LUT[i*3+c]=a[1][c]+(b[1][c]-a[1][c])*u}
      legend.style.background='linear-gradient(90deg,'+STOPS.map(function(s){return'rgb('+s[1].join(',')+') '+s[0]*100+'%'}).join(',')+')'})();
    function load(src){return new Promise(function(res,rej){var i=new Image();i.onload=function(){res(i)};i.onerror=rej;i.src=src})}
    function blur(a,w,h,r){
      var t=new Float32Array(a.length),n=2*r+1,x,y,k,s;
      for(y=0;y<h;y++){s=0;for(k=-r;k<=r;k++)s+=a[y*w+Math.min(w-1,Math.max(0,k))];
        for(x=0;x<w;x++){t[y*w+x]=s/n;s+=a[y*w+Math.min(w-1,x+r+1)]-a[y*w+Math.max(0,x-r)]}}
      for(x=0;x<w;x++){s=0;for(k=-r;k<=r;k++)s+=t[Math.min(h-1,Math.max(0,k))*w+x];
        for(y=0;y<h;y++){a[y*w+x]=s/n;s+=t[Math.min(h-1,y+r+1)*w+x]-t[Math.max(0,y-r)*w+x]}}
      return a}
    function thermal(img,w,h){
      var c=d.createElement('canvas');c.width=w;c.height=h;var x=c.getContext('2d');x.drawImage(img,0,0,w,h);
      var im=x.getImageData(0,0,w,h),P=im.data,n=w*h,H=new Float32Array(n),veg=new Uint8Array(n),sky=new Uint8Array(n),low=new Uint8Array(n),i,p,r,g,b,L,xx,y;
      for(i=0;i<n;i++){p=i*4;r=P[p];g=P[p+1];b=P[p+2];
        if(b>r+18&&b>g-4)sky[i]=1;else if(g>=r-10&&g>b+18)veg[i]=1;
        var mx=Math.max(r,g,b),mn=Math.min(r,g,b);if(mx>150&&mx-mn<28)low[i]=1}
      for(var pass=0;pass<14;pass++){var nx=sky.slice();
        for(y=1;y<h*.6;y++)for(xx=1;xx<w-1;xx++){i=y*w+xx;if(!sky[i]&&low[i]&&(sky[i-1]|sky[i+1]|sky[i-w]|sky[i+w]))nx[i]=1}
        sky=nx}
      for(i=0;i<n;i++){p=i*4;r=P[p];g=P[p+1];b=P[p+2];L=(.3*r+.59*g+.11*b)/255;
        H[i]=sky[i]?.04+.06*L:veg[i]?.12+.2*L:Math.min(1,.34+.55*Math.pow(L,1.1)+(r>b+30?.06:0))}
      var raw=H.slice();blur(H,w,h,3);
      for(i=0;i<n;i++){H[i]=H[i]*.8+raw[i]*.2;var k=Math.round(Math.max(0,Math.min(1,H[i]))*255)*3;P[i*4]=LUT[k];P[i*4+1]=LUT[k+1];P[i*4+2]=LUT[k+2];P[i*4+3]=255}
      x.putImageData(im,0,0);return c}
    function analyse(i){
      if(cache[i])return cache[i];
      return cache[i]=Promise.all([load('assets/img/'+S[i][0]+'-before.jpg'),load('assets/img/'+S[i][0]+'-after.jpg')]).then(function(im){
        var o={b:im[0],a:im[1]},h=Math.round(AW*im[0].naturalHeight/im[0].naturalWidth);
        try{o.tb=thermal(o.b,AW,h);o.ta=thermal(o.a,AW,h)}catch(e){o.tainted=true}
        return o});
    }
    function blit(cv,src){cv.width=src.width||src.naturalWidth;cv.height=src.height||src.naturalHeight;cv.getContext('2d').drawImage(src,0,0)}

    function paint(){
      if(!cur)return;var o=cur;st.dataset.mode=mode;
      $('.heat',st).style.display=(mode==='heat'&&o.tainted)?'block':'none';
      if(mode==='heat'&&!o.tainted){blit(CB,o.tb);blit(CA,o.ta)}else{blit(CB,o.b);blit(CA,o.a)}
      tag.textContent=mode==='heat'?'Existing city · thermal view':'Existing city · render';
      note.textContent=o.tainted&&mode==='heat'?'Your browser blocked reading the images (open the site over http or GitHub Pages for the thermal view). Showing the render with a decorative tint.':NOTES[mode];
      root.classList.toggle('no-px',!!o.tainted)}
    function pick(i){
      var my=++reqId;busy.classList.add('on');
      [].forEach.call(tabs.children,function(b,j){b.setAttribute('aria-selected',j==i)});
      cap.textContent=S[i][2];
      analyse(i).then(function(o){if(my!==reqId)return;cur=o;busy.classList.remove('on');paint();st.classList.remove('swap');void st.offsetWidth;st.classList.add('swap')});
    }
    S.forEach(function(s,i){var b=d.createElement('button');b.type='button';b.setAttribute('role','tab');b.innerHTML='<small>0'+(i+1)+'</small>'+s[1];b.onclick=function(){auto=false;pick(i)};tabs.appendChild(b)});

    // ---------- lens ----------
    function size(){st.style.setProperty('--rpx',(rad*st.getBoundingClientRect().width)+'px')}
    function place(){st.style.setProperty('--x',(pos.x*100)+'%');st.style.setProperty('--y',(pos.y*100)+'%')}
    function move(cx,cy){var r=st.getBoundingClientRect();pos.x=Math.max(0,Math.min(1,(cx-r.left)/r.width));pos.y=Math.max(0,Math.min(1,(cy-r.top)/r.height));place()}
    st.addEventListener('pointermove',function(e){if(!full&&(e.pointerType==='mouse'||e.buttons||e.pressure)){auto=false;move(e.clientX,e.clientY)}});
    st.addEventListener('pointerdown',function(e){auto=false;st.setPointerCapture&&st.setPointerCapture(e.pointerId);if(!full)move(e.clientX,e.clientY)});
    st.addEventListener('keydown',function(e){var k={ArrowLeft:[-.04,0],ArrowRight:[.04,0],ArrowUp:[0,-.04],ArrowDown:[0,.04]}[e.key];if(!k)return;e.preventDefault();auto=false;
      pos.x=Math.max(0,Math.min(1,pos.x+k[0]));pos.y=Math.max(0,Math.min(1,pos.y+k[1]));place()});
    $('#lr').oninput=function(){rad=this.value/100;size()};
    var fb=$('#lf');
    fb.onclick=function(){full=!full;st.classList.toggle('full',full);fb.textContent=full?'Back to lens':'Reveal full scene'};
    $('.seg',root).addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;
      [].forEach.call(b.parentNode.children,function(x){x.setAttribute('aria-pressed',x===b)});mode=b.dataset.v;paint()});
    addEventListener('resize',size);
    // the card can be display:none (3D world) when this runs, so the radius measured 0: re-measure whenever the stage gets a size
    if('ResizeObserver' in window)new ResizeObserver(function(){size();place()}).observe(st);
    size();place();

    // gentle idle sweep until the first touch
    var t=0,vis=false;
    if('IntersectionObserver' in window)new IntersectionObserver(function(en){vis=en[0].isIntersecting}).observe(st);else vis=true;
    (function f(){if(vis&&auto&&!full){t+=.011;pos.x=.5+.3*Math.sin(t);pos.y=.5+.16*Math.sin(t*1.7);place();requestAnimationFrame(f)}else setTimeout(function(){requestAnimationFrame(f)},200)})();
    size();place();pick(3);
  }
  // chapter rail + progress
  var ch=[['journey','Evolution'],['define','Problem'],['ideas','Ideas'],['finalists','Choice'],['proto1','Prototype 1'],['proto2','Prototype 2'],['p3','Prototype 3'],['role','My role']],
   rail=d.createElement('nav'),pg=d.createElement('div');rail.className='ch-rail';rail.setAttribute('aria-label','Chapters');pg.className='ch-prog';
  ch.forEach(function(c,i){var s=d.getElementById(c[0]);if(!s)return;s.setAttribute('data-num','1');var h=s.querySelector('.sec-head');if(h)h.setAttribute('data-n','0'+(i+1));
    var a=d.createElement('a');a.href='#'+c[0];a.innerHTML='<span>'+c[1]+'</span>';a.dataset.t=c[0];rail.appendChild(a)});
  d.body.appendChild(rail);d.body.appendChild(pg);
  var secEls=ch.map(function(c){return d.getElementById(c[0])}),lastCur=null,tk=0;
  function onScroll(){tk=0;var h=d.documentElement,m=h.scrollHeight-innerHeight;pg.style.transform='scaleX('+(m>0?scrollY/m:0)+')';
    var cur='',lim=innerHeight*.45;
    for(var i=0;i<secEls.length;i++){var s=secEls[i];if(s&&s.getBoundingClientRect().top<lim)cur=ch[i][0]}
    if(cur===lastCur)return;lastCur=cur;
    [].forEach.call(rail.children,function(a){a.classList.toggle('on',a.dataset.t===cur)})}
  addEventListener('scroll',function(){if(!tk)tk=requestAnimationFrame(onScroll)},{passive:true});onScroll();
})();
