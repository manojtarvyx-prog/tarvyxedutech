/* TarvyX premium interactions — loaded globally, works on every page. */
(function () {
  // Animated number counters: <span data-countup="3200">0</span>
  function animateCount(el) {
    const target = parseFloat(el.getAttribute('data-countup'));
    if (isNaN(target)) return;
    const duration = 900;
    const start = performance.now();
    function tick(now) {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * eased).toLocaleString();
      if (p < 1) requestAnimationFrame(tick);
      else el.textContent = target.toLocaleString();
    }
    requestAnimationFrame(tick);
  }
  document.querySelectorAll('[data-countup]').forEach(animateCount);

  // Progress ring fill animation: element has --pct set inline; animate from 0
  document.querySelectorAll('.ring-animate').forEach(function (ring) {
    const target = ring.style.getPropertyValue('--pct');
    ring.style.setProperty('--pct', '0%');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      ring.style.transition = 'background 1.1s cubic-bezier(.2,.8,.2,1)';
      ring.style.setProperty('--pct', target);
    }));
  });

  // Bar-width animation: element has data-width-target (percentage) — width starts at 0, animates in
  document.querySelectorAll('[data-width-target]').forEach(function (bar) {
    const target = bar.getAttribute('data-width-target');
    bar.style.width = '0%';
    requestAnimationFrame(() => requestAnimationFrame(() => {
      bar.style.width = target;
    }));
  });

  // Reusable confetti burst for achievement moments (badge unlock, celebrate, etc.)
  // Usage: window.fireConfetti() or window.fireConfetti(document.querySelector('#el'))
  window.fireConfetti = function (originEl) {
    const colors = ['#8B5CF6','#A855F7','#F97316','#2563EB','#16A34A'];
    const rect = originEl ? originEl.getBoundingClientRect() : null;
    const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 3;
    for (let i = 0; i < 14; i++) {
      const span = document.createElement('span');
      span.className = 'cf';
      span.style.background = colors[Math.floor(Math.random() * colors.length)];
      const angle = Math.random() * Math.PI * 2;
      const dist = 60 + Math.random() * 90;
      span.style.left = (cx + Math.cos(angle) * dist * 0.3) + 'px';
      span.style.top = (cy + Math.sin(angle) * dist * 0.3) + 'px';
      document.body.appendChild(span);
      setTimeout(() => span.remove(), 950);
    }
  };
})();

// Lightweight safety guard: prevent runaway programmatic click/focus storms.
(function(){
  const WINDOW_MS = 1000;
  const MAX_PER_WINDOW = 6; // allow up to 6 programmatic calls per element per second
  function hitGuard(el, key){
    try{
      const now = Date.now();
      if(!el.__tick) el.__tick = {};
      if(!el.__tick[key]) el.__tick[key] = [];
      const arr = el.__tick[key];
      arr.push(now);
      while(arr.length && now - arr[0] > WINDOW_MS) arr.shift();
      return arr.length > MAX_PER_WINDOW;
    }catch(e){ return false; }
  }
  const _elClick = Element.prototype.click;
  Element.prototype.click = function(){
    if(hitGuard(this,'click')) return; // swallow excessive programmatic clicks
    return _elClick.apply(this, arguments);
  };
  const _dispatch = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function(ev){
    if(ev && ev.type === 'click'){
      const tgt = this instanceof Element ? this : (this && this.nodeType?this:null);
      if(tgt && hitGuard(tgt,'dispatch_click')) return false;
    }
    return _dispatch.apply(this, arguments);
  };
  const _focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function(){
    if(hitGuard(this,'focus')) return;
    try{ return _focus.apply(this, arguments); } catch(e){}
  };
})();
