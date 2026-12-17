(function(){
  var root=document.documentElement,btn=document.getElementById('theme');
  function dark(){return root.getAttribute('data-theme')!=='light'}
  function label(){if(btn)btn.setAttribute('aria-label',dark()?'Switch to light mode':'Switch to dark mode')}
  try{var s=localStorage.getItem('nuur-theme');if(s)root.setAttribute('data-theme',s)}catch(e){}
  label();
  if(btn)btn.addEventListener('click',function(){var n=dark()?'light':'dark';root.setAttribute('data-theme',n);try{localStorage.setItem('nuur-theme',n)}catch(e){}label()});
  var mb=document.getElementById('menu'),mn=document.getElementById('mnav');
  if(mb&&mn){
    function set(o){mn.hidden=!o;mb.setAttribute('aria-expanded',o?'true':'false')}
    mb.addEventListener('click',function(){set(mn.hidden)});
    mn.addEventListener('click',function(e){if(e.target.tagName==='A')set(false)});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!mn.hidden){set(false);mb.focus()}});
  }
  // steps
  var steps=[].slice.call(document.querySelectorAll('.step')),scenes=[].slice.call(document.querySelectorAll('#demo .scene'));
  function pick(i,focus){steps.forEach(function(b,j){b.setAttribute('aria-selected',j===i?'true':'false')});scenes.forEach(function(sc,j){sc.hidden=j!==i;sc.classList.remove('play');if(j===i){void sc.offsetWidth;sc.classList.add('play')}});if(focus)steps[i].focus()}
  steps.forEach(function(b,i){b.addEventListener('click',function(){pick(i)});});
  if(steps.length)pick(0);
  // tabs
  var tabs=[].slice.call(document.querySelectorAll('.tl button')),panes=[].slice.call(document.querySelectorAll('#feat .scene')),cap=document.getElementById('cap');
  function show(i,focus){tabs.forEach(function(t,j){var on=j===i;t.setAttribute('aria-selected',on?'true':'false');t.tabIndex=on?0:-1});panes.forEach(function(p,j){p.hidden=j!==i;p.classList.remove('play');if(j===i){void p.offsetWidth;p.classList.add('play')}});if(cap)cap.textContent=tabs[i].getAttribute('data-cap');if(focus)tabs[i].focus()}
  tabs.forEach(function(t,i){t.addEventListener('click',function(){show(i)});t.addEventListener('keydown',function(e){var j=null;if(e.key==='ArrowRight')j=(i+1)%tabs.length;else if(e.key==='ArrowLeft')j=(i+tabs.length-1)%tabs.length;if(j!==null){e.preventDefault();show(j,true)}})});
  if(tabs.length)show(0);
  // reveal
  var items=document.querySelectorAll('.rv-in,.stmt p');
  if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{threshold:.35});items.forEach(function(el){io.observe(el)})}
  else items.forEach(function(el){el.classList.add('in')});
  // one faq open at a time
  var fq=document.querySelectorAll('.faqs details');
  fq.forEach(function(d){d.addEventListener('toggle',function(){if(d.open)fq.forEach(function(o){if(o!==d)o.open=false})})});
})();
