(function(){
  var mb=document.getElementById('menu'),mn=document.getElementById('mnav');
  if(mb&&mn){
    function set(o){mn.hidden=!o;mb.setAttribute('aria-expanded',o?'true':'false')}
    mb.addEventListener('click',function(){set(mn.hidden)});
    mn.addEventListener('click',function(e){if(e.target.tagName==='A')set(false)});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!mn.hidden){set(false);mb.focus()}});
  }
  var steps=[].slice.call(document.querySelectorAll('.step')),scenes=[].slice.call(document.querySelectorAll('#demo .scene'));
  function pick(i){steps.forEach(function(b,j){b.setAttribute('aria-selected',j===i?'true':'false')});scenes.forEach(function(sc,j){sc.hidden=j!==i;sc.classList.remove('play');if(j===i){void sc.offsetWidth;sc.classList.add('play')}})}
  steps.forEach(function(b,i){b.addEventListener('click',function(){pick(i)})});
  if(steps.length)pick(0);
  var items=[].slice.call(document.querySelectorAll('.acc li'));
  items.forEach(function(li){var b=li.querySelector('button');b.addEventListener('click',function(){var o=li.classList.contains('open');items.forEach(function(x){x.classList.remove('open');x.querySelector('button').setAttribute('aria-expanded','false');x.querySelector('.pm').textContent='+'});if(!o){li.classList.add('open');b.setAttribute('aria-expanded','true');li.querySelector('.pm').textContent='\u2212'}})});
  // try a check-in
  var mood=null,pri=null,out=document.getElementById('out'),btn=document.getElementById('go');
  function sel(group,cb){group.addEventListener('click',function(e){var t=e.target.closest('button');if(!t)return;[].forEach.call(group.querySelectorAll('button'),function(x){x.setAttribute('aria-pressed',x===t?'true':'false')});cb(t.textContent.trim())})}
  var mg=document.getElementById('moods'),pg=document.getElementById('pris');
  if(mg&&pg&&btn&&out){
    sel(mg,function(v){mood=v});sel(pg,function(v){pri=v});
    btn.addEventListener('click',function(){
      if(!mood||!pri){out.textContent='Pick a mood and a priority first, then tap Check in.';return}
      out.innerHTML='Saved. Mood: <em>'+mood+' of 5</em>. Today\u2019s priority: <em>'+pri.replace(/</g,'&lt;')+'</em>.<br>Streak: <em>13 days</em>. See you tomorrow.';
    });
  }
  var rv=document.querySelectorAll('.rv-in');
  if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{threshold:.2});rv.forEach(function(el){io.observe(el)})}else rv.forEach(function(el){el.classList.add('in')});
  var fq=document.querySelectorAll('.faqs details');
  fq.forEach(function(d){d.addEventListener('toggle',function(){if(d.open)fq.forEach(function(o){if(o!==d)o.open=false})})});
})();
