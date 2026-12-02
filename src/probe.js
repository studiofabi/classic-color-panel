/*
 * Diagnostics: reports what this Premiere/UXP build supports and dumps every Lumetri parameter
 * (index, display name, value kind, value) of the target clip to the panel and to
 * <plugin data folder>/lumetri-params.json. "Write test" checks which params accept writes.
 */
(function () {
  const LC = (window.LC = window.LC || {});
  const { h } = LC.dom;

  function capabilities() {
    const caps = {};
    try {
      const uxp = require('uxp');
      caps.uxpVersion = uxp.versions && uxp.versions.uxp;
      caps.host = uxp.host && (uxp.host.name + ' ' + uxp.host.version + (uxp.host.buildNumber ? ' (' + uxp.host.buildNumber + ')' : ''));
    } catch (e) { caps.uxp = 'n/a'; }
    caps.devicePixelRatio = window.devicePixelRatio;
    caps.PointerEvent = 'PointerEvent' in window;
    caps.localStorage = (function () { try { localStorage.setItem('cc.t', '1'); return localStorage.getItem('cc.t') === '1'; } catch (e) { return false; } })();
    const c = document.createElement('canvas');
    const ctx = c.getContext && c.getContext('2d');
    caps.canvas2d = !!ctx;
    if (ctx) {
      ['arc', 'ellipse', 'bezierCurveTo', 'quadraticCurveTo', 'createLinearGradient', 'createRadialGradient',
        'createConicGradient', 'getImageData', 'putImageData', 'createImageData', 'drawImage', 'fillText',
        'setTransform', 'scale', 'clip', 'setLineDash', 'save', 'restore', 'roundRect']
        .forEach((m) => { caps['ctx.' + m] = typeof ctx[m] === 'function'; });
    }
    return caps;
  }

  function visualTests() {
    const wrap = h('div', { style: { padding: '8px 12px' } });
    const row = h('div', { style: { display: 'flex', flexDirection: 'row', alignItems: 'center' } });
    // 1. canvas: hue ring via arcs + radial gradient + line
    const cv = LC.dom.hiCanvas(70, 70);
    try {
      const g = cv.ctx;
      for (let a = 0; a < 360; a += 3) {
        g.beginPath();
        g.strokeStyle = 'hsl(' + a + ',100%,50%)';
        g.lineWidth = 10;
        g.arc(35, 35, 28, (a - 92) * Math.PI / 180, (a - 88) * Math.PI / 180);
        g.stroke();
      }
      if (g.createRadialGradient) {
        const rg = g.createRadialGradient(35, 35, 0, 35, 35, 22);
        rg.addColorStop(0, '#666'); rg.addColorStop(1, '#222');
        g.fillStyle = rg; g.beginPath(); g.arc(35, 35, 22, 0, Math.PI * 2); g.fill();
      }
      g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); g.moveTo(10, 60); g.bezierCurveTo(30, 60, 40, 10, 60, 10); g.stroke();
    } catch (e) { /* reported by caps */ }
    row.appendChild(h('div', { style: { marginRight: '10px' } }, [cv.canvas, h('div', { text: 'canvas', style: { fontSize: '10px' } })]));
    // 2. inline svg
    const svgBox = h('div', { html: '<svg width="70" height="70" viewBox="0 0 70 70"><defs><linearGradient id="t1" x1="0" x2="1"><stop offset="0" stop-color="#3b78dc"/><stop offset="1" stop-color="#e49a33"/></linearGradient></defs><circle cx="35" cy="35" r="28" fill="none" stroke="url(#t1)" stroke-width="10"/><path d="M10 60 C30 60 40 10 60 10" stroke="#fff" fill="none"/></svg>' });
    row.appendChild(h('div', { style: { marginRight: '10px' } }, [svgBox, h('div', { text: 'svg', style: { fontSize: '10px' } })]));
    // 3. css gradient
    const css = h('div', { style: { width: '70px', height: '70px', background: 'linear-gradient(90deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)', borderRadius: '35px' } });
    row.appendChild(h('div', {}, [css, h('div', { text: 'css', style: { fontSize: '10px' } })]));
    wrap.appendChild(row);
    return wrap;
  }

  async function dump(ctx) {
    const result = { when: new Date().toISOString(), caps: capabilities(), state: ctx.state };
    if (ctx.state !== 'ok') return result;
    result.sequence = ctx.sequenceName;
    result.clip = ctx.clipName;
    result.viaPlayhead = ctx.viaPlayhead;
    result.components = [];
    const n = ctx.chain.getComponentCount();
    for (let i = 0; i < n; i++) {
      const c = ctx.chain.getComponentAtIndex(i);
      result.components.push({ i, match: await c.getMatchName(), name: await c.getDisplayName(), params: c.getParamCount() });
    }
    result.lumetri = [];
    for (const L of ctx.lumetris) {
      const recs = await LC.host.readParams(L.component, ctx);
      result.lumetri.push({
        index: L.index, name: L.name, match: L.matchName,
        params: recs.map((r) => ({ i: r.index, name: r.name, kind: r.kind, value: r.value, tv: r.timeVarying, err: r.error })),
      });
    }
    return result;
  }

  /** Try writing each param once (value + small delta, then restore) and record which ones accept it. */
  async function writeTest(ctx) {
    const L = ctx.lumetris[0];
    if (!L) return { error: 'no lumetri' };
    const recs = await LC.host.readParams(L.component, ctx);
    const out = [];
    for (const r of recs) {
      let probeVal;
      if (r.kind === 'number') probeVal = r.value + 1;
      else if (r.kind === 'bool') probeVal = !r.value;
      else if (r.kind === 'color') probeVal = { r: 0.6, g: 0.4, b: 0.3, a: 1 };
      else { out.push({ i: r.index, name: r.name, kind: r.kind, write: 'skipped' }); continue; }
      const orig = r.value;
      let res = 'ok';
      try {
        LC.host.write(ctx, [{ rec: r, value: probeVal }], 'Classic Color probe');
        const back = LC.host.normalise(await r.param.getStartValue());
        const same = JSON.stringify(back.value) === JSON.stringify(probeVal) ||
          (back.kind === 'number' && Math.abs(back.value - probeVal) < 1e-4);
        if (!same) res = 'no-effect (read back ' + JSON.stringify(back.value) + ')';
        LC.host.write(ctx, [{ rec: r, value: orig }], 'Classic Color probe');
      } catch (e) { res = 'error: ' + (e && e.message ? e.message : e); }
      out.push({ i: r.index, name: r.name, kind: r.kind, write: res });
    }
    return out;
  }

  // ---------- introspection of the opaque params and the API surface ----------
  function protoNames(o) {
    const s = new Set();
    let p = o, d = 0;
    while (p && p !== Object.prototype && d < 6) {
      try { Object.getOwnPropertyNames(p).forEach((n) => s.add(n)); } catch (e) { /* ignore */ }
      p = Object.getPrototypeOf(p); d++;
    }
    return Array.from(s).sort();
  }
  function describe(v) {
    if (v === null) return 'null';
    if (v === undefined) return 'undefined';
    const r = { type: typeof v };
    try { r.ctor = v.constructor && v.constructor.name; } catch (e) { /* ignore */ }
    if (typeof v === 'object') {
      try { r.keys = Object.keys(v); } catch (e) { /* ignore */ }
      try { r.proto = protoNames(v).slice(0, 40); } catch (e) { /* ignore */ }
    }
    try { r.json = JSON.stringify(v).slice(0, 400); } catch (e) { r.json = 'unserialisable'; }
    try { r.str = String(v).slice(0, 200); } catch (e) { /* ignore */ }
    if (v && typeof v === 'object' && 'value' in v) r.inner = describe(v.value);
    return r;
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const errText = (e) => String(e && e.message ? e.message : e);

  async function snapshot(component) {
    const out = {};
    const n = component.getParamCount();
    for (let i = 0; i < n; i++) {
      try { out[i] = JSON.stringify(LC.host.normalise(await component.getParam(i).getStartValue())); } catch (e) { out[i] = 'ERR'; }
    }
    return out;
  }
  function diff(a, b) {
    const d = {};
    Object.keys(b).forEach((k) => { if (a[k] !== b[k]) d[k] = [a[k], b[k]]; });
    return d;
  }

  /** Read-only everywhere; the write experiments only run in the scratch project (name starts with "cc-test"). */
  async function introspect(ctx) {
    const ppro = LC.host.ppro;
    const L = ctx.lumetris[0];
    const comp = L.component;
    const out = { when: new Date().toISOString(), project: ctx.project.name };
    out.pproKeys = Object.keys(ppro).sort();
    out.api = {
      component: protoNames(comp), chain: protoNames(ctx.chain), clip: protoNames(ctx.clip),
      project: protoNames(ctx.project), sequence: protoNames(ctx.sequence), param: protoNames(comp.getParam(14)),
    };
    try { out.api.keyframe = protoNames(comp.getParam(14).createKeyframe(0)); } catch (e) { out.api.keyframeErr = errText(e); }
    ['Keyframe', 'ComponentParam', 'Component', 'VideoComponentChain', 'LUT', 'Color', 'TickTime', 'Constants']
      .forEach((k) => { if (ppro[k]) out.api['static.' + k] = Object.getOwnPropertyNames(ppro[k]).sort(); });

    const opaque = [0, 6, 7, 34, 35, 37, 44, 53, 58, 61, 79, 87, 99, 100, 115, 119, 122, 123, 124, 126, 127, 128, 129];
    out.params = {};
    for (const i of opaque) {
      const p = comp.getParam(i);
      const r = { name: p.displayName, own: Object.keys(p) };
      try { r.start = describe(await p.getStartValue()); } catch (e) { r.startErr = errText(e); }
      try { r.atZero = describe(await p.getValueAtTime(ppro.TickTime.TIME_ZERO)); } catch (e) { r.atZeroErr = errText(e); }
      try { r.tv = p.isTimeVarying(); } catch (e) { r.tvErr = errText(e); }
      for (const m of ['areKeyframesSupported', 'getKeyframeListAsTickTimes', 'getParamType', 'getType', 'getMatchName', 'getValueType']) {
        if (typeof p[m] === 'function') { try { r[m] = describe(await p[m]()); } catch (e) { r[m] = 'ERR ' + errText(e); } }
      }
      out.params[i] = r;
    }

    if (!/^cc-test/i.test(ctx.project.name || '')) { out.writes = 'skipped (not the scratch project)'; return out; }

    // 1. Can an opaque param take any value?
    const samples = {
      string: '', text: 'x', number: 0, array: [0, 0], object: {}, buffer: new ArrayBuffer(8),
      point: new ppro.PointF(0.5, 0.5), color: new ppro.Color(0.5, 0.5, 0.5, 1), bool: true,
    };
    out.opaqueWrites = {};
    for (const i of [53, 79, 44, 0]) {
      const p = comp.getParam(i);
      const res = {};
      for (const k in samples) {
        let kf;
        try { kf = p.createKeyframe(samples[k]); } catch (e) { res[k] = 'createKeyframe: ' + errText(e); continue; }
        try {
          const before = describe(await p.getStartValue());
          let ok;
          ctx.project.lockedAccess(() => { ok = ctx.project.executeTransaction((ca) => ca.addAction(p.createSetValueAction(kf, true)), 'CC probe'); });
          res[k] = { ok, before, after: describe(await p.getStartValue()) };
        } catch (e) { res[k] = 'set: ' + errText(e); }
      }
      out.opaqueWrites[i] = res;
    }

    // 2. Side effects of popups and unnamed booleans (diff all params, then restore)
    const base = await snapshot(comp);
    out.effects = {};
    const tryParam = async (i, v, restore) => {
      const p = comp.getParam(i);
      try {
        ctx.project.lockedAccess(() => { ctx.project.executeTransaction((ca) => ca.addAction(p.createSetValueAction(p.createKeyframe(v), true)), 'CC probe'); });
        await wait(1200);
        out.effects[i + '=' + JSON.stringify(v)] = diff(base, await snapshot(comp));
      } catch (e) { out.effects[i + '=' + JSON.stringify(v)] = 'ERR ' + errText(e); }
      try { ctx.project.lockedAccess(() => { ctx.project.executeTransaction((ca) => ca.addAction(p.createSetValueAction(p.createKeyframe(restore), true)), 'CC probe'); }); } catch (e) { /* ignore */ }
      await wait(300);
    };
    for (const v of [1, 2, 5]) await tryParam(34, v, 0);
    for (const v of [1, 2]) await tryParam(6, v, 0);
    await tryParam(37, 0, 28);
    for (const i of [1, 9, 10, 26, 27, 75, 76, 77, 88, 90, 91, 92]) {
      const cur = JSON.parse(base[i]);
      if (cur && cur.kind === 'bool') await tryParam(i, !cur.value, cur.value);
    }
    await tryParam(89, 1, 0);
    out.afterRestore = diff(base, await snapshot(comp));
    return out;
  }


  /** Second pass: can getKeyframePtr hand back the ArbData of curves/wheels, and can it be re-applied? */
  async function introspect2(ctx) {
    const ppro = LC.host.ppro;
    const comp = ctx.lumetris[0].component;
    const out = { when: new Date().toISOString(), project: ctx.project.name, ptr: {} };
    const T0 = ppro.TickTime.TIME_ZERO;
    for (const i of [0, 44, 53, 58, 79, 87, 99]) {
      const p = comp.getParam(i);
      const r = {};
      let kp = null;
      try { kp = await p.getKeyframePtr(T0); r.ptr = describe(kp); } catch (e) { r.ptrErr = errText(e); }
      try { const fk = await p.findNearestKeyframe(T0, T0); r.nearest = describe(fk); } catch (e) { r.nearestErr = errText(e); }
      if (kp && /^cc-test/i.test(ctx.project.name || '')) {
        for (const [label, v] of [['ptr', kp], ['ptr.value', kp && kp.value]]) {
          try {
            const kf = p.createKeyframe(v);
            let ok;
            ctx.project.lockedAccess(() => { ok = ctx.project.executeTransaction((ca) => ca.addAction(p.createSetValueAction(kf, true)), 'CC probe'); });
            r['set:' + label] = { ok };
          } catch (e) { r['set:' + label] = 'ERR ' + errText(e); }
        }
      }
      out.ptr[i] = r;
    }
    return out;
  }

  /** Renders frames to the data folder while switching the two "Look" / "Input LUT" params (scratch project only). */
  async function lookTest(ctx) {
    const ppro = LC.host.ppro;
    const out = { when: new Date().toISOString(), project: ctx.project.name };
    out.exporterStatics = ppro.Exporter ? Object.getOwnPropertyNames(ppro.Exporter) : 'no Exporter';
    if (!/^cc-test/i.test(ctx.project.name || '')) { out.skipped = 'not the scratch project'; return out; }
    const comp = ctx.lumetris[0].component;
    const dir = (await require('uxp').storage.localFileSystem.getDataFolder()).nativePath;
    const t = ppro.TickTime.createWithSeconds(2);
    const set = (i, v) => {
      const p = comp.getParam(i);
      ctx.project.lockedAccess(() => { ctx.project.executeTransaction((ca) => ca.addAction(p.createSetValueAction(p.createKeyframe(v), true)), 'CC probe'); });
    };
    const shot = async (name) => {
      await wait(1200);
      try { out[name] = await ppro.Exporter.exportSequenceFrame(ctx.sequence, t, name + '.png', dir, 480, 270); } catch (e) { out[name] = 'ERR ' + errText(e); }
      await wait(1500);
    };
    set(34, 0); set(35, 0); set(6, 0); set(7, 0);
    await shot('a_none');
    set(34, 11); await shot('b_look34_11');
    set(34, 0); set(35, 11); await shot('c_look35_11');
    set(35, 0); set(6, 1); await shot('d_lut6_1');
    set(6, 0); set(7, 1); await shot('e_lut7_1');
    set(7, 0);
    return out;
  }

  /** Renders a small frame for Look values 0..16 so the list order can be measured (scratch project only). */
  async function lookScan(ctx) {
    const ppro = LC.host.ppro;
    const out = { when: new Date().toISOString(), project: ctx.project.name };
    if (!/^cc-test/i.test(ctx.project.name || '')) { out.skipped = 'not the scratch project'; return out; }
    const comp = ctx.lumetris[0].component;
    const dir = (await require('uxp').storage.localFileSystem.getDataFolder()).nativePath;
    const t = ppro.TickTime.createWithSeconds(2);
    const p = comp.getParam(34);
    for (let v = 0; v <= 68; v++) {
      ctx.project.lockedAccess(() => { ctx.project.executeTransaction((ca) => ca.addAction(p.createSetValueAction(p.createKeyframe(v), true)), 'CC probe'); });
      await wait(700);
      try { out['v' + v] = await ppro.Exporter.exportSequenceFrame(ctx.sequence, t, 'scan_' + (v < 10 ? '0' : '') + v + '.png', dir, 96, 54); } catch (e) { out['v' + v] = 'ERR ' + errText(e); }
      await wait(900);
    }
    ctx.project.lockedAccess(() => { ctx.project.executeTransaction((ca) => ca.addAction(p.createSetValueAction(p.createKeyframe(0), true)), 'CC probe'); });
    return out;
  }

  /** Sets Look=12 and Input LUT=3 on the first Lumetri, then saves the scratch project so the file can be inspected. */
  async function saveTest(ctx) {
    const out = { when: new Date().toISOString(), project: ctx.project.name };
    if (!/^cc-test/i.test(ctx.project.name || '')) { out.skipped = 'not the scratch project'; return out; }
    const comp = ctx.lumetris[0].component;
    const set = (i, v) => { const p = comp.getParam(i); ctx.project.lockedAccess(() => { ctx.project.executeTransaction((ca) => ca.addAction(p.createSetValueAction(p.createKeyframe(v), true)), 'CC probe'); }); };
    set(34, 12); set(6, 3);
    await wait(1500);
    try { out.saved = await ctx.project.save(); } catch (e) { out.saved = 'ERR ' + errText(e); }
    out.path = ctx.project.path;
    return out;
  }

  /** Dev builds: run the introspection once, as soon as a clip with Lumetri is targeted. */
  function autoIntrospect() {
    let done = false, tries = 0;
    const timer = setInterval(async () => {
      if (done || ++tries > 120) { clearInterval(timer); return; }
      try {
        const ctx = await LC.host.getContext();
        if (ctx.state !== 'ok' || !ctx.lumetris.length) return;
        done = true;
        clearInterval(timer);
        console.log('[CC-PROBE] introspect start');
        let res;
        try { res = await lookScan(ctx); } catch (e) { res = { error: e && e.stack ? e.stack : String(e) }; }
        const path = await LC.host.saveJSON('lookscan.json', res);
        console.log('[CC-PROBE] introspect saved ' + path);
      } catch (e) { console.log('[CC-PROBE] introspect loop ' + e); }
    }, 1000);
  }

  function render(container) {
    container.innerHTML = '';
    const out = h('div', { class: 'diag', text: 'Press "Run probe" with a clip selected.' });
    const runBtn = LC.ui.button('Run probe', {}, async () => {
      out.textContent = 'Running…';
      try {
        const ctx = await LC.host.getContext();
        const res = await dump(ctx);
        const path = await LC.host.saveJSON('lumetri-params.json', res);
        out.textContent = (path ? 'Saved: ' + path + '\n\n' : '') + JSON.stringify(res, null, 1);
      } catch (e) { out.textContent = 'Probe failed: ' + (e && e.stack ? e.stack : e); }
    });
    const addBtn = LC.ui.button('Add Lumetri', {}, async () => {
      try {
        const ctx = await LC.host.getContext();
        if (ctx.state !== 'ok') { out.textContent = 'No clip: ' + ctx.state; return; }
        const ok = await LC.host.addLumetri(ctx);
        out.textContent = 'addLumetri → ' + ok;
      } catch (e) { out.textContent = 'Add failed: ' + (e && e.stack ? e.stack : e); }
    });
    const wtBtn = LC.ui.button('Write test', {}, async () => {
      out.textContent = 'Writing…';
      try {
        const ctx = await LC.host.getContext();
        const res = await writeTest(ctx);
        const path = await LC.host.saveJSON('lumetri-write-test.json', res);
        out.textContent = (path ? 'Saved: ' + path + '\n\n' : '') + JSON.stringify(res, null, 1);
      } catch (e) { out.textContent = 'Write test failed: ' + (e && e.stack ? e.stack : e); }
    });
    const bar = h('div', { class: 'row', style: { padding: '8px 12px' } }, [runBtn.el, addBtn.el, wtBtn.el]);
    const capsEl = h('div', { class: 'diag', text: JSON.stringify(capabilities(), null, 1) });
    const scroller = h('div', { class: 'scroller' }, [visualTests(), bar, out, capsEl]);
    container.appendChild(scroller);
  }

  LC.probe = { render, capabilities, dump, writeTest, introspect, autoIntrospect };
})();
