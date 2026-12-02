/* Small DOM + drag helpers shared by all widgets. Works in UXP and in a desktop browser. */
(function () {
  const LC = (window.LC = window.LC || {});

  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k.indexOf('on') === 0 && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    if (children != null) {
      (Array.isArray(children) ? children : [children]).forEach((c) => {
        if (c == null || c === false) return;
        el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      });
    }
    return el;
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  /**
   * Start a pointer drag. Uses document-level listeners so it keeps tracking when the pointer
   * leaves the element (pointer capture is not reliable in every UXP build).
   * onMove(ev, dx, dy) gets deltas from the drag start. onEnd(ev, moved) fires once.
   */
  function drag(downEvent, onMove, onEnd) {
    const sx = downEvent.clientX, sy = downEvent.clientY;
    let moved = false;
    const useMouse = !('PointerEvent' in window) || downEvent.type === 'mousedown';
    const MOVE = useMouse ? 'mousemove' : 'pointermove';
    const UP = useMouse ? 'mouseup' : 'pointerup';
    function move(e) {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) moved = true;
      onMove && onMove(e, dx, dy);
      e.preventDefault && e.preventDefault();
    }
    function up(e) {
      document.removeEventListener(MOVE, move);
      document.removeEventListener(UP, up);
      if (!useMouse) document.removeEventListener('pointercancel', up);
      onEnd && onEnd(e, moved);
    }
    document.addEventListener(MOVE, move);
    document.addEventListener(UP, up);
    if (!useMouse) document.addEventListener('pointercancel', up);
  }

  /** Bind "press" across pointer + mouse without double firing. */
  function onPress(el, fn) {
    if ('PointerEvent' in window) el.addEventListener('pointerdown', (e) => { if (e.button === 0) fn(e); });
    else el.addEventListener('mousedown', (e) => { if (e.button === 0) fn(e); });
  }

  /**
   * Tap = press and release on the same spot. Used instead of 'click', which Premiere's UXP
   * does not reliably dispatch on plain elements.
   */
  function onTap(el, fn) {
    let down = null;
    const DOWN = 'PointerEvent' in window ? 'pointerdown' : 'mousedown';
    const UP = 'PointerEvent' in window ? 'pointerup' : 'mouseup';
    el.addEventListener(DOWN, (e) => { if (e.button === 0) down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener(UP, (e) => {
      if (!down || e.button !== 0) return;
      const near = Math.abs(e.clientX - down.x) < 6 && Math.abs(e.clientY - down.y) < 6;
      down = null;
      if (near) fn(e);
    });
  }

  /** Double tap within 350 ms (dblclick is not dispatched on divs in UXP). */
  function onDouble(el, fn) {
    let last = 0;
    onTap(el, (e) => {
      const now = Date.now();
      if (now - last < 350) { last = 0; fn(e); } else last = now;
    });
  }

  function fmt(v, decimals) {
    const d = decimals == null ? 1 : decimals;
    const s = Number(v).toFixed(d);
    return s === '-0.0' || s === '-0' || s === '-0.00' ? s.slice(1) : s;
  }

  /** Throttle to at most one call per `ms`, always delivering the latest args, plus a flush. */
  function throttle(fn, ms) {
    let last = 0, timer = null, pending = null;
    function run() { timer = null; last = Date.now(); const a = pending; pending = null; fn.apply(null, a); }
    function t() {
      pending = arguments;
      const wait = ms - (Date.now() - last);
      if (wait <= 0) { if (timer) { clearTimeout(timer); timer = null; } run(); }
      else if (!timer) timer = setTimeout(run, wait);
    }
    t.flush = function () { if (timer) { clearTimeout(timer); run(); } };
    t.cancel = function () { if (timer) clearTimeout(timer); timer = null; pending = null; };
    return t;
  }

  /** HiDPI-aware canvas. Returns {canvas, ctx, w, h, resize(w,h)} in CSS pixels. */
  function hiCanvas(w, hgt) {
    const c = document.createElement('canvas');
    const api = { canvas: c, ctx: null, w: w, h: hgt, dpr: 1 };
    api.resize = function (nw, nh) {
      api.w = nw; api.h = nh;
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      api.dpr = dpr;
      c.width = Math.round(nw * dpr);
      c.height = Math.round(nh * dpr);
      c.style.width = nw + 'px';
      c.style.height = nh + 'px';
      api.ctx = c.getContext('2d');
      if (api.ctx.setTransform) api.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      else if (api.ctx.scale) api.ctx.scale(dpr, dpr);
    };
    api.resize(w, hgt);
    return api;
  }

  /** Local coordinates of a pointer event relative to an element. */
  function local(el, e) {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  }

  // Icons as small inline SVG strings (UXP renders inline SVG in innerHTML; fallback glyphs below).
  const ICON = {
    chevRight: '<svg viewBox="0 0 10 10" width="10" height="10"><path d="M3 1.5 L6.5 5 L3 8.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
    chevLeft: '<svg viewBox="0 0 10 10" width="10" height="10"><path d="M6.5 1.5 L3 5 L6.5 8.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
    chevDown: '<svg viewBox="0 0 10 10" width="10" height="10"><path d="M1.5 3 L5 6.5 L8.5 3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
    ddArrow: '<svg viewBox="0 0 10 10" width="10" height="10"><path d="M1.5 3.5 L5 7 L8.5 3.5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
    eyedropper: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M11.6 1.6a1.9 1.9 0 0 1 2.7 2.7l-1.6 1.6.7.7-1.1 1.1-.7-.7-5.6 5.6c-.3.3-.7.5-1.1.5H3.6l-1.5 1.5-.9-.9 1.5-1.5v-1.3c0-.4.2-.8.5-1.1l5.6-5.6-.7-.7 1.1-1.1.7.7zM4 10.9v1.1h1.1l5.5-5.5-1.1-1.1z" fill="currentColor"/></svg>',
    eyedropperPlus: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M11.6 1.6a1.9 1.9 0 0 1 2.7 2.7l-1.6 1.6.7.7-1.1 1.1-.7-.7-5.6 5.6c-.3.3-.7.5-1.1.5H3.6l-1.5 1.5-.9-.9 1.5-1.5v-1.3c0-.4.2-.8.5-1.1l5.6-5.6-.7-.7 1.1-1.1.7.7zM4 10.9v1.1h1.1l5.5-5.5-1.1-1.1z" fill="currentColor"/><path d="M12 10.5h4M14 8.5v4" stroke="currentColor" stroke-width="1.2"/></svg>',
    eyedropperMinus: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M11.6 1.6a1.9 1.9 0 0 1 2.7 2.7l-1.6 1.6.7.7-1.1 1.1-.7-.7-5.6 5.6c-.3.3-.7.5-1.1.5H3.6l-1.5 1.5-.9-.9 1.5-1.5v-1.3c0-.4.2-.8.5-1.1l5.6-5.6-.7-.7 1.1-1.1.7.7zM4 10.9v1.1h1.1l5.5-5.5-1.1-1.1z" fill="currentColor"/><path d="M12 10.5h4" stroke="currentColor" stroke-width="1.2"/></svg>',
    wand: '<svg viewBox="0 0 16 16" width="13" height="13"><path d="M2 13.3 10.6 4.7l1.1 1.1L3.1 14.4z" fill="currentColor"/><path d="M12 1v2M12 5v2M9 4h2M13 4h2M5 2v1.6M4.2 2.8h1.6" stroke="currentColor" stroke-width="1.1"/></svg>',
    reset: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M3.2 5.5A5.2 5.2 0 1 1 3 10.4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M1.6 2.4v4.2h4.2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
    source: '<svg viewBox="0 0 14 12" width="13" height="11"><rect x="0.6" y="0.6" width="12.8" height="10.8" rx="1.5" fill="none" stroke="currentColor"/><rect x="3" y="3" width="8" height="6" fill="currentColor" opacity="0.6"/></svg>',
    sequence: '<svg viewBox="0 0 14 12" width="13" height="11"><path d="M1 2h6M1 6h12M4 10h8" stroke="currentColor" stroke-width="1.6"/></svg>',
    invert: '<svg viewBox="0 0 14 14" width="13" height="13"><rect x="0.6" y="0.6" width="12.8" height="12.8" rx="1.5" fill="none" stroke="currentColor"/><path d="M1 13 13 1v12z" fill="currentColor"/></svg>',
    oneWheel: '<svg viewBox="0 0 12 12" width="11" height="11"><circle cx="6" cy="6" r="4" fill="currentColor"/></svg>',
    threeWheels: '<svg viewBox="0 0 14 12" width="13" height="11"><circle cx="4.5" cy="4.5" r="3" fill="currentColor"/><circle cx="9.5" cy="4.5" r="3" fill="currentColor" opacity="0.8"/><circle cx="7" cy="8.5" r="3" fill="currentColor" opacity="0.6"/></svg>',
  };

  function icon(name) {
    const span = document.createElement('span');
    span.className = 'ico';
    span.innerHTML = ICON[name] || '';
    return span;
  }

  LC.dom = { h, clamp, drag, onPress, onTap, onDouble, fmt, throttle, hiCanvas, local, icon, ICON };
})();
