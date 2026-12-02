/*
 * Canvas drawings for the parts of the Lumetri panel whose data Premiere 27 keeps from plugins:
 * color wheels, RGB / hue curves and the HSL key bars. They are drawn in their neutral state.
 * UXP canvas has arc/gradients/paths but no ellipse, conic gradient, text or images, so everything is built from arcs.
 */
(function () {
  const LC = (window.LC = window.LC || {});
  const { h, hiCanvas } = LC.dom;
  const rad = (d) => (d * Math.PI) / 180;

  // UXP drops canvas drawing done while the canvas sits in a collapsed (display:none) section,
  // so every drawing registers a painter and is repainted whenever a section opens.
  const painters = [];
  function painted(c, paint) {
    const run = () => { c.ctx.clearRect(0, 0, c.w, c.h); paint(c.ctx); };
    run();
    painters.push({ canvas: c.canvas, run });
    return c;
  }
  function repaint() {
    for (let i = painters.length - 1; i >= 0; i--) {
      const p = painters[i];
      if (!p.canvas.isConnected && p.canvas.parentNode == null) { painters.splice(i, 1); continue; }
      try { p.run(); } catch (e) { /* ignore */ }
    }
  }

  // Hue ring: red sits upper-left of 12 o'clock like a vectorscope; hue runs counter-clockwise.
  function hueRing(g, cx, cy, r, width) {
    for (let a = 0; a < 360; a += 2) {
      const ang = -(103 + a);
      g.beginPath();
      g.strokeStyle = 'hsl(' + a + ',62%,48%)';
      g.lineWidth = width;
      g.arc(cx, cy, r, rad(ang - 1.6), rad(ang + 1.6));
      g.stroke();
    }
  }

  /** A color wheel with its vertical luma slider on the left. */
  function wheel(size, label) {
    const W = size + 18;
    const c = hiCanvas(W, size);
    const cx = 18 + size / 2, cy = size / 2, R = size / 2 - 2;
    painted(c, (g) => {
    // luma slider
    g.fillStyle = '#555555';
    g.fillRect(5, 8, 2, size - 16);
    g.strokeStyle = '#cfcfcf';
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(6, cy, 4, 0, Math.PI * 2); g.stroke();
    // ring + disc
    hueRing(g, cx, cy, R - 2, 4);
    const rg = g.createRadialGradient(cx, cy, 0, cx, cy, R - 4);
    rg.addColorStop(0, '#3b3b3b');
    rg.addColorStop(1, '#272727');
    g.fillStyle = rg;
    g.beginPath(); g.arc(cx, cy, R - 4, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.10)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(cx - R + 8, cy); g.lineTo(cx + R - 8, cy);
    g.moveTo(cx, cy - R + 8); g.lineTo(cx, cy + R - 8);
    g.stroke();
    g.strokeStyle = '#e6e6e6';
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI * 2); g.stroke();
    });
    return h('div', { class: 'wheel-cell' }, [c.canvas, label ? h('div', { class: 'wheel-label', text: label }) : null]);
  }

  function grid(g, w, hgt, n) {
    g.fillStyle = '#1d1d1d';
    g.fillRect(0, 0, w, hgt);
    g.strokeStyle = '#333333';
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 1; i < n; i++) {
      const x = Math.round((w * i) / n) + 0.5, y = Math.round((hgt * i) / n) + 0.5;
      g.moveTo(x, 0); g.lineTo(x, hgt);
      g.moveTo(0, y); g.lineTo(w, y);
    }
    g.stroke();
    g.strokeStyle = '#3e3e3e';
    g.beginPath(); g.moveTo(0.5, 0.5); g.lineTo(w - 0.5, 0.5); g.lineTo(w - 0.5, hgt - 0.5); g.lineTo(0.5, hgt - 0.5); g.lineTo(0.5, 0.5); g.stroke();
  }

  const CHANNEL_COLORS = { luma: '#ffffff', red: '#ff4a4a', green: '#4ade4a', blue: '#4a7dff' };

  /** RGB curve: grid with the identity diagonal in the selected channel colour. */
  function rgbCurve(size, channel) {
    const c = hiCanvas(size, size);
    return painted(c, (g) => {
      grid(g, size, size, 4);
      g.strokeStyle = CHANNEL_COLORS[channel || 'luma'];
      g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(1, size - 1); g.lineTo(size - 1, 1); g.stroke();
    });
  }

  const HUE_STOPS = ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ff0000'];
  function band(g, x, y, w, hgt, stops) {
    const lg = g.createLinearGradient(x, 0, x + w, 0);
    stops.forEach((s, i) => lg.addColorStop(i / (stops.length - 1), s));
    g.fillStyle = lg;
    g.fillRect(x, y, w, hgt);
  }

  /** Hue / luma / sat curve: grid, a colour band along the bottom and a flat line. */
  function hueCurve(w, hgt, kind) {
    const c = hiCanvas(w, hgt);
    return painted(c, (g) => {
    grid(g, w, hgt - 10, 6);
    const stops = kind === 'lumaSat' ? ['#000000', '#ffffff'] : kind === 'satSat' ? ['#808080', '#ff3030'] : HUE_STOPS;
    band(g, 0, hgt - 8, w, 8, stops);
    g.strokeStyle = '#d8d8d8';
    g.lineWidth = 1.2;
    const y = kind === 'satSat' ? null : Math.round((hgt - 10) / 2) + 0.5;
    g.beginPath();
    if (y == null) { g.moveTo(1, hgt - 11); g.lineTo(w - 1, 1); } else { g.moveTo(1, y); g.lineTo(w - 1, y); }
    g.stroke();
    });
  }

  /** HSL key bar: gradient with range handles at the extremes (neutral key). */
  function keyBar(w, kind) {
    const H = 22;
    const c = hiCanvas(w, H);
    return painted(c, (g) => {
    const stops = kind === 'H' ? HUE_STOPS : kind === 'S' ? ['#808080', '#ff2020'] : ['#000000', '#ffffff'];
    band(g, 0, 7, w, 8, stops);
    g.fillStyle = '#cfcfcf';
    [[1, 0], [w - 1, 0]].forEach(([x]) => {
      g.beginPath(); g.moveTo(x - 4, 0); g.lineTo(x + 4, 0); g.lineTo(x, 6); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(x - 4, H); g.lineTo(x + 4, H); g.lineTo(x, H - 6); g.closePath(); g.fill();
    });
    });
  }

  LC.gfx = { wheel, rgbCurve, hueCurve, keyBar, repaint, CHANNEL_COLORS };
})();
