// v2 Unseen-style chrome: loader, menu overlay, cursor
(function(){
  var d=document,reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  function el(t,c,h){var e=d.createElement(t);if(c)e.className=c;if(h)e.innerHTML=h;return e}
  // Loader (once per session)
  var seen=false;try{seen=sessionStorage.getItem('u-seen')}catch(e){}
  if(!seen&&!reduce){
    var L=el('div','u-load','<span>G</span><span>R</span><span>A</span><span>N</span><span>T</span><span>·</span><small>(Loading)</small>');
    d.body.appendChild(L);d.body.style.overflow='hidden';
    setTimeout(function(){L.classList.add('out');d.body.style.overflow='';try{sessionStorage.setItem('u-seen',1)}catch(e){}},600);
    setTimeout(function(){L.remove()},1500);
  }
  // Menu
  var menu=d.getElementById('u-menu'),btn=d.getElementById('u-burger');
  if(menu&&btn){btn.addEventListener('click',function(){var o=menu.classList.toggle('open');btn.textContent=o?'Close':'Menu';d.documentElement.style.overflow=o?'hidden':''});
    menu.addEventListener('click',function(e){if(e.target.closest('a')){menu.classList.remove('open');btn.textContent='Menu';d.documentElement.style.overflow=''}})}
  // Cursor: follows the pointer exactly (no easing), one transform write per frame
  if(matchMedia('(hover:hover)').matches){
    var c=el('div','u-cur');d.body.appendChild(c);var cx=0,cy=0,pend=0;
    c.style.left='0';c.style.top='0';c.style.margin='0';c.style.willChange='transform';c.style.opacity='0';
    function place(){pend=0;c.style.transform='translate3d('+cx+'px,'+cy+'px,0) translate(-50%,-50%)'}
    addEventListener('pointermove',function(e){if(e.pointerType&&e.pointerType!=='mouse')return;cx=e.clientX;cy=e.clientY;c.style.opacity='';if(!pend)pend=requestAnimationFrame(place)},{passive:true});
    d.documentElement.addEventListener('mouseleave',function(){c.style.opacity='0'});
    var big=false;
    d.addEventListener('pointerover',function(e){var b=!!(e.target.closest&&e.target.closest('a,button,.cs-rail,input'));if(b!==big){big=b;c.classList.toggle('big',b)}},{passive:true});
  }
})();
