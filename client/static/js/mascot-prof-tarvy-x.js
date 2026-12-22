/**
 * TarvyX "Prof. TarvyX" mascot — flat-artwork controller.
 *
 * This drives the exact uploaded fox PNG (static/img/prof-tarvy-x-fox.png) as a single
 * image. Because the art is one flattened layer (no separate arm/eye/mouth pieces),
 * everything here is a WHOLE-IMAGE transform: position, rotation, scale, skew.
 * No blinking, independent paw movement, or lip-sync — that needs the art cut into
 * layers first. See mascot-hoodie.js for the layered-SVG version if that's wanted.
 *
 * Requires GSAP loaded first.
 *
 * Usage:
 *   <div class="prof-tarvy-x-wrap" id="profTarvyX">
 *     <img src="/static/img/prof-tarvy-x-fox.png" alt="Prof. TarvyX">
 *   </div>
 *   <script src="/static/js/mascot-prof-tarvy-x.js"></script>
 *   <script>
 *     const fox = new ProfTarvyXFox('#profTarvyX');
 *     fox.walkIn();
 *     fox.celebrate();
 *     fox.confused();
 *   </script>
 */
class ProfTarvyXFox {
  constructor(selector, opts = {}) {
    this.wrap = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (!this.wrap) { console.warn('ProfTarvyXFox: mount element not found'); return; }
    this.img = this.wrap.querySelector('img');

    this.opts = Object.assign({
      idleTimeout: 10000,
      followCursor: true,
    }, opts);

    this.state = 'dormant';
    this.timelines = {};
    this._idleTimer = null;
    this._bubbleEl = null;

    this._bindGlobalListeners();
  }

  /* ---------------- lifecycle ---------------- */

  walkIn(toX = 0) {
    if (!this.img) return;
    this.state = 'walking-in';
    gsap.set(this.wrap, { x: -window.innerWidth * 0.6, opacity: 1 });
    this._startWalkBob();

    gsap.to(this.wrap, {
      x: toX, duration: 1.5, ease: 'power2.out',
      onComplete: () => { this._stopWalkBob(); this._enterIdle(); }
    });
  }

  walkToSection(sectionSelector) {
    const target = typeof sectionSelector === 'string'
      ? document.querySelector(sectionSelector) : sectionSelector;
    if (!target) return;
    this._killAllLoops();
    this.state = 'walking';
    this.wrap.classList.add('is-floating');

    const rect = target.getBoundingClientRect();
    const destX = rect.left + rect.width / 2 - this.wrap.offsetWidth / 2;
    const destY = rect.top + 20;

    this._startWalkBob();
    gsap.to(this.wrap, {
      left: destX, top: destY, duration: 1, ease: 'power2.inOut',
      onComplete: () => { this._stopWalkBob(); this._enterIdle(); }
    });
  }

  /* ---------------- idle loop ---------------- */

  _enterIdle() {
    this.state = 'idle';
    this._breathingLoop();
    this._swayLoop();
    this._resetIdleTimer();
  }

  _breathingLoop() {
    this._kill('breathe');
    this.timelines.breathe = gsap.to(this.img, {
      scaleY: 1.025, scaleX: 1.008,
      transformOrigin: '50% 100%',
      duration: 2, ease: 'sine.inOut', yoyo: true, repeat: -1
    });
  }

  _swayLoop() {
    this._kill('sway');
    this.timelines.sway = gsap.to(this.wrap, {
      rotation: 1.2, transformOrigin: '50% 100%',
      duration: 2.6, ease: 'sine.inOut', yoyo: true, repeat: -1
    });
  }

  /* ---------------- reactive behaviors ---------------- */

  followCursor(x, y) {
    if (this.state !== 'idle' || !this.opts.followCursor) return;
    const rect = this.wrap.getBoundingClientRect();
    const dx = gsap.utils.clamp(-4, 4, (x - (rect.left + rect.width / 2)) / 120);
    gsap.to(this.img, { rotation: dx, transformOrigin: '50% 100%', duration: 0.5, ease: 'sine.out' });
  }

  pointAt(targetEl) {
    if (!targetEl) return;
    const foxRect = this.wrap.getBoundingClientRect();
    const t = targetEl.getBoundingClientRect();
    const towardsLeft = (t.left + t.width / 2) < (foxRect.left + foxRect.width / 2);
    gsap.to(this.wrap, {
      rotation: towardsLeft ? -5 : 5,
      x: '+=0',
      skewX: towardsLeft ? -2 : 2,
      duration: 0.4, ease: 'power2.out'
    });
  }

  unpoint() {
    gsap.to(this.wrap, { rotation: 0, skewX: 0, duration: 0.4, ease: 'power2.inOut' });
  }

  celebrate(message = 'Nice work! 🎉') {
    this._kill('sway');
    this.state = 'busy';
    const tl = gsap.timeline({ onComplete: () => this._enterIdle() });
    tl.to(this.wrap, { y: -36, duration: 0.28, ease: 'power2.out' })
      .to(this.wrap, { y: 0, duration: 0.32, ease: 'bounce.out' })
      .to(this.img, { rotation: -6, duration: 0.12, yoyo: true, repeat: 3 }, '<');
    this._showBubble(message, 1600);
  }

  confused(message = 'Hmm, something went wrong 🤔') {
    this._kill('sway');
    this.state = 'busy';
    const tl = gsap.timeline({ onComplete: () => this._enterIdle() });
    tl.to(this.img, { rotation: -6, duration: 0.15 })
      .to(this.img, { rotation: 6, duration: 0.15 })
      .to(this.img, { rotation: -4, duration: 0.15 })
      .to(this.img, { rotation: 0, duration: 0.15 });
    this._showBubble(message, 1800);
  }

  /* ---------------- inactivity ---------------- */

  _resetIdleTimer() {
    clearTimeout(this._idleTimer);
    this._idleTimer = setTimeout(() => this._settle(), this.opts.idleTimeout);
  }

  _settle() {
    if (this.state !== 'idle') return;
    this._kill('sway');
    this.state = 'sitting';
    const tl = gsap.timeline({ onComplete: () => this._enterIdle() });
    tl.to(this.wrap, { scaleY: 0.92, y: 10, duration: 0.35, ease: 'power1.out' })
      .to({}, { duration: 1.4 })
      .to(this.wrap, { scaleY: 1, y: 0, duration: 0.35, ease: 'power1.inOut' });
  }

  /* ---------------- utils ---------------- */

  _startWalkBob() {
    this.timelines.walkbob = gsap.to(this.wrap, {
      y: -8, duration: 0.22, yoyo: true, repeat: -1, ease: 'sine.inOut'
    });
  }
  _stopWalkBob() {
    this._kill('walkbob');
    gsap.to(this.wrap, { y: 0, duration: 0.2 });
  }

  _kill(name) {
    if (this.timelines[name]) { this.timelines[name].kill(); delete this.timelines[name]; }
  }
  _killAllLoops() { Object.keys(this.timelines).forEach(k => this._kill(k)); }

  _showBubble(text, duration = 1500) {
    if (!this._bubbleEl) {
      this._bubbleEl = document.createElement('div');
      this._bubbleEl.className = 'hoodie-fox-bubble';
      this.wrap.appendChild(this._bubbleEl);
    }
    this._bubbleEl.textContent = text;
    gsap.fromTo(this._bubbleEl,
      { opacity: 0, y: 6 },
      { opacity: 1, y: 0, duration: 0.25,
        onComplete: () => gsap.to(this._bubbleEl, { opacity: 0, y: -6, duration: 0.3, delay: duration / 1000 })
      });
  }

  _bindGlobalListeners() {
    if (this.opts.followCursor) {
      document.addEventListener('mousemove', (e) => {
        this.followCursor(e.clientX, e.clientY);
        this._resetIdleTimer();
      });
    }
    ['scroll', 'keydown', 'click', 'touchstart'].forEach(evt =>
      document.addEventListener(evt, () => this._resetIdleTimer(), { passive: true })
    );
    document.querySelectorAll('[data-fox-point]').forEach(btn => {
      btn.addEventListener('mouseenter', () => this.pointAt(btn));
      btn.addEventListener('mouseleave', () => this.unpoint());
    });
  }
}

window.ProfTarvyXFox = ProfTarvyXFox;
