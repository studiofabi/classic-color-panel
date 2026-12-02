/*
 * Classic Color: the Premiere 26 Lumetri Color panel layout, driving the built-in Lumetri Color effect
 * of the selected clip (or the top clip under the playhead when nothing is selected).
 */
(function () {
  const LC = (window.LC = window.LC || {});
  const { h, throttle, icon } = LC.dom;
  const ui = LC.ui;
  const gfx = LC.gfx;
  const host = LC.host;
  const { P, SLIDERS, INPUT_LUTS, LOOKS, lutName, HUE_CURVES, DEFAULTS } = LC.params;

  const LOCKED_TEXT = 'Premiere 27 does not let plugins edit this part of Lumetri Color. Adjust it in Properties ▸ Lumetri Color.';
  const SECTION_KEYS = ['basicOn', 'creativeOn', 'curvesOn', 'wheelsOn', 'hslOn', 'vigOn'];

  const state = {
    ctx: null, recs: null, instance: 0, instanceName: null,
    dragUntil: 0, refreshing: false, pending: false, lastPlayer: null, lastSeq: null,
    unsubTracks: null, unsubGlobal: null, poll: null, statusTimer: null, fxSaved: null,
  };
  const controls = {}; // param key -> { update(rec) }
  let els = {};

  const msg = (e) => String(e && e.message ? e.message : e);
  const rec = (key) => (state.recs ? state.recs[P[key]] : null);

  // ---------------------------------------------------------------- status line
  function status(text, sticky) {
    if (!els.status) return;
    clearTimeout(state.statusTimer);
    els.status.textContent = text;
    if (!sticky) state.statusTimer = setTimeout(showContextStatus, 4000);
  }
  function showContextStatus() {
    const c = state.ctx;
    if (!c || c.state !== 'ok') return;
    const L = c.lumetris[state.instance];
    els.status.textContent = c.sequenceName + '  •  ' + c.clipName + (L ? '  •  ' + L.name : '  •  no Lumetri Color yet') +
      (c.viaPlayhead ? '  (under playhead)' : '');
  }

  // ---------------------------------------------------------------- writing
  const queue = new Map();
  let undoLabel = 'Adjust';
  let writing = Promise.resolve();

  async function ensureLumetri() {
    const c = state.ctx;
    if (!c || c.state !== 'ok') { status('Select a clip in the timeline first.'); return false; }
    if (c.lumetris.length) return true;
    await host.addLumetri(c);
    await refreshNow();
    return !!(state.ctx && state.ctx.lumetris && state.ctx.lumetris.length);
  }

  function flushQueue() {
    if (!queue.size) return;
    const pending = Array.from(queue.entries());
    queue.clear();
    const label = undoLabel;
    writing = writing.then(async () => {
      try {
        if (!(await ensureLumetri())) return;
        const changes = [];
        pending.forEach(([k, v]) => {
          const r = rec(k);
          if (r && (r.kind === 'number' || r.kind === 'bool' || r.kind === 'color')) changes.push({ rec: r, value: v });
        });
        if (changes.length) host.write(state.ctx, changes, 'Classic Color: ' + label);
      } catch (e) { status('Could not apply ' + label + ': ' + msg(e)); }
    });
  }
  const throttledFlush = throttle(flushQueue, 90);

  /** Queue a param change. 'drag' writes at most ~11x/second; 'end' writes immediately. */
  function setParam(key, value, phase, label) {
    queue.set(key, value);
    undoLabel = label || key;
    if (phase === 'drag') { state.dragUntil = Date.now() + 500; throttledFlush(); } else { throttledFlush.cancel(); flushQueue(); }
  }
  function setMany(values, label) {
    Object.keys(values).forEach((k) => queue.set(k, values[k]));
    undoLabel = label;
    throttledFlush.cancel();
    flushQueue();
  }

  // ---------------------------------------------------------------- control factories
  function bindSlider(spec, extra) {
    const s = ui.slider(Object.assign({}, spec, extra || {}, {
      onChange: (v, phase) => setParam(spec.key, v, phase, spec.label),
    }));
    controls[spec.key] = { update: (r) => { if (r && r.kind === 'number') s.set(r.value); else s.set(spec.def); } };
    return s.el;
  }
  function sliders(list) { return list.map((sp) => bindSlider(sp)); }

  function bindSwitch(owner, key, label) {
    controls[key] = { update: (r) => owner.setEnabled(r && r.kind === 'bool' ? r.value : true) };
    return (on) => setParam(key, on, 'end', label + (on ? ' On' : ' Off'));
  }

  function bindCheckbox(label, key, undo) {
    const cb = ui.checkbox(label, false, (on) => setParam(key, on, 'end', undo || label));
    controls[key] = { update: (r) => cb.set(r && r.kind === 'bool' ? r.value : false) };
    return cb;
  }

  function lockedNote() { return h('div', { class: 'locked', text: LOCKED_TEXT }); }

  function labelRow(label, control, extraCls) {
    return h('div', { class: 'row ctl' + (extraCls ? ' ' + extraCls : '') }, [h('div', { class: 'label', text: label }), h('div', { class: 'grow' }, control)]);
  }

  // Input LUT and Look store a menu position. When a plugin sets that number, Premiere 27 shows the
  // matching name but renders a different file. Tested with exported frames: Look 14, named
  // "Monochrome Kodak 5205", rendered in colour; Look 29, named "SL CLEAN FUJI A HDR", rendered black
  // and white. Picking in Premiere's own menu applies the named file, so these two only display what
  // is set. Input LUT was not tested on its own and is locked for the same reason.
  const LUT_TEXT = 'Premiere 27 renders the wrong Look or LUT when a plugin picks one. Pick them in Effect Controls ▸ Lumetri Color; the choice shows here.';
  function bindLutDisplay(key, names, onSet) {
    const dd = ui.dropdown([{ label: 'None', value: 0 }], 0, null, { cls: 'grow-dd readonly' });
    dd.setEnabled(false);
    dd.el.title = LUT_TEXT;
    LC.dom.onTap(dd.el, () => status(LUT_TEXT));
    controls[key] = {
      update: (r) => {
        const v = r && r.kind === 'number' ? Math.round(r.value) : 0;
        dd.setItems([{ label: lutName(names, v), value: v }], v);
        onSet && onSet(v);
      },
    };
    return dd;
  }

  // ---------------------------------------------------------------- sections
  function buildBasic() {
    const sec = ui.section('basic', 'Basic Correction', { open: true });
    hookSectionSwitch(sec, 'basicOn', 'Basic Correction');

    const lut = bindLutDisplay('inputLut', INPUT_LUTS);
    sec.body.appendChild(labelRow('Input LUT', lut.el));

    const color = ui.sub('basic.color', 'Color');
    const wbSwatch = h('div', { class: 'wb-swatch' });
    const eyedrop = h('div', { class: 'eyedropper disabled', html: LC.dom.ICON.eyedropper, title: 'Sampling the Program Monitor is not available to plugins' });
    LC.dom.onTap(eyedrop, () => status('Premiere 27 does not let plugins sample the Program Monitor. Use Temperature and Tint.'));
    color.body.appendChild(h('div', { class: 'row ctl' }, [h('div', { class: 'label', text: 'White Balance' }), eyedrop, wbSwatch]));
    controls.wb = { update: (r) => { const c = r && r.kind === 'color' ? r.value : { r: 0.75, g: 0.75, b: 0.75 }; wbSwatch.style.background = 'rgb(' + [c.r, c.g, c.b].map((x) => Math.round(x * 255)).join(',') + ')'; } };
    sliders(SLIDERS.basicColor).forEach((e) => color.body.appendChild(e));
    sec.body.appendChild(color.el);

    const light = ui.sub('basic.light', 'Light');
    sliders(SLIDERS.basicLight).forEach((e) => light.body.appendChild(e));
    sec.body.appendChild(light.el);

    const reset = ui.button('Reset', {}, () => {
      const v = { temp: 0, tint: 0, sat: 100, exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0 };
      setMany(v, 'Reset Basic Correction');
    });
    const auto = ui.button('Auto', {}, () => {
      setParam('auto', true, 'end', 'Auto');
      status('Auto Tone running…');
      setTimeout(refresh, 1500);
    });
    sec.body.appendChild(h('div', { class: 'row buttons' }, [h('div', { class: 'grow' }), reset.el, auto.el]));
    return sec.el;
  }

  function hookSectionSwitch(sec, key, label) {
    if (!sec.switch) return;
    const onToggle = bindSwitch(sec, key, label);
    // replace the widget's local handler with one that also writes to Premiere
    const old = sec.switch.el;
    const fresh = old.cloneNode(true);
    old.parentNode.replaceChild(fresh, old);
    sec.switch.el = fresh;
    LC.dom.onTap(fresh, (e) => {
      e.stopPropagation();
      const on = !fresh.classList.contains('on');
      fresh.classList.toggle('on', on);
      sec.el.classList.toggle('disabled', !on);
      onToggle(on);
    });
    sec.setEnabled = (on) => { fresh.classList.toggle('on', !!on); sec.el.classList.toggle('disabled', !on); };
  }

  function buildCreative() {
    const sec = ui.section('creative', 'Creative');
    hookSectionSwitch(sec, 'creativeOn', 'Creative');
    const name = h('div', { class: 'look-name', text: 'None' });
    const thumb = h('div', { class: 'look-thumb' }, name);
    const lookDD = bindLutDisplay('look', LOOKS, (v) => { name.textContent = lutName(LOOKS, v); });
    // Shown in place like the old panel, but they cannot step: see bindLutDisplay.
    const left = h('div', { class: 'arrow l disabled', html: LC.dom.ICON.chevLeft, title: LUT_TEXT });
    const right = h('div', { class: 'arrow r disabled', html: LC.dom.ICON.chevRight, title: LUT_TEXT });
    LC.dom.onTap(left, () => status(LUT_TEXT));
    LC.dom.onTap(right, () => status(LUT_TEXT));
    sec.body.appendChild(labelRow('Look', lookDD.el));
    sec.body.appendChild(h('div', { class: 'look-preview' }, [thumb, left, right]));
    sec.body.appendChild(h('div', { class: 'locked', text: LUT_TEXT }));
    sliders(SLIDERS.creative).forEach((e) => sec.body.appendChild(e));

    const adj = ui.sub('creative.adj', 'Adjustments');
    sliders(SLIDERS.creativeAdj).forEach((e) => adj.body.appendChild(e));
    adj.body.appendChild(h('div', { class: 'wheels small locked-area' }, [gfx.wheel(96, 'Shadow Tint'), gfx.wheel(96, 'Highlight Tint')]));
    adj.body.appendChild(lockedNote());
    adj.body.appendChild(bindSlider({ label: 'Tint Balance', key: 'tintBalance', min: -100, max: 100, def: 0, decimals: 1 }));
    sec.body.appendChild(adj.el);
    return sec.el;
  }

  function buildCurves() {
    const sec = ui.section('curves', 'Curves');
    hookSectionSwitch(sec, 'curvesOn', 'Curves');

    const rgb = ui.sub('curves.rgb', 'RGB Curves', { withSwitch: true });
    hookSubSwitch(rgb, 'rgbOn', 'RGB Curves');
    const wrap = h('div', { class: 'canvas-wrap locked-area' });
    let channel = 'luma';
    const draw = () => { wrap.innerHTML = ''; wrap.appendChild(gfx.rgbCurve(220, channel).canvas); };
    const dots = h('div', { class: 'channel-dots' });
    Object.keys(gfx.CHANNEL_COLORS).forEach((ch) => {
      const d = h('div', { class: 'dot' + (ch === channel ? ' sel' : ''), style: { background: gfx.CHANNEL_COLORS[ch] } });
      LC.dom.onTap(d, () => { channel = ch; Array.from(dots.childNodes).forEach((n) => n.classList.remove('sel')); d.classList.add('sel'); draw(); });
      dots.appendChild(d);
    });
    draw();
    rgb.body.appendChild(dots);
    rgb.body.appendChild(wrap);
    rgb.body.appendChild(lockedNote());
    sec.body.appendChild(rgb.el);

    const hs = ui.sub('curves.hue', 'Hue Saturation Curves');
    HUE_CURVES.forEach((cv) => {
      const s = ui.sub('curves.' + cv.id, cv.title, { withSwitch: true, open: cv.id === 'hueSat' });
      hookSubSwitch(s, cv.on, cv.title);
      const sel = h('div', { class: 'eyedropper disabled', html: LC.dom.ICON.eyedropper, title: 'Sampling the Program Monitor is not available to plugins' });
      LC.dom.onTap(sel, () => status('Premiere 27 does not let plugins sample the Program Monitor.'));
      const swatch = h('div', { class: 'wb-swatch' });
      controls[cv.sel] = { update: (r) => { const c = r && r.kind === 'color' ? r.value : null; swatch.style.background = c ? 'rgb(' + [c.r, c.g, c.b].map((x) => Math.round(x * 255)).join(',') + ')' : 'transparent'; } };
      s.body.appendChild(h('div', { class: 'row ctl' }, [h('div', { class: 'label', text: 'Selector' }), sel, swatch]));
      s.body.appendChild(h('div', { class: 'canvas-wrap locked-area' }, gfx.hueCurve(240, 120, cv.id).canvas));
      hs.body.appendChild(s.el);
    });
    hs.body.appendChild(lockedNote());
    sec.body.appendChild(hs.el);
    return sec.el;
  }

  function hookSubSwitch(sub, key, label) {
    if (!sub.switch) return;
    const onToggle = bindSwitch(sub, key, label);
    const old = sub.switch.el;
    const fresh = old.cloneNode(true);
    old.parentNode.replaceChild(fresh, old);
    sub.switch.el = fresh;
    LC.dom.onTap(fresh, (e) => {
      e.stopPropagation();
      const on = !fresh.classList.contains('on');
      fresh.classList.toggle('on', on);
      sub.el.classList.toggle('disabled', !on);
      onToggle(on);
    });
    sub.setEnabled = (on) => { fresh.classList.toggle('on', !!on); sub.el.classList.toggle('disabled', !on); };
  }

  function buildWheels() {
    const sec = ui.section('wheels', 'Color Wheels & Match');
    hookSectionSwitch(sec, 'wheelsOn', 'Color Wheels');
    const cmp = ui.button('Comparison View', { disabled: true });
    cmp.el.title = 'Not available to plugins in Premiere 27';
    sec.body.appendChild(h('div', { class: 'row buttons center' }, [cmp.el]));
    const face = bindCheckbox('Face Detection', 'faceDetect');
    const match = ui.button('Apply Match', { disabled: true });
    match.el.title = 'Not available to plugins in Premiere 27';
    sec.body.appendChild(h('div', { class: 'row buttons' }, [face.el, h('div', { class: 'grow' }), match.el]));
    sec.body.appendChild(h('div', { class: 'wheels locked-area' }, [gfx.wheel(120, 'Midtones')]));
    sec.body.appendChild(h('div', { class: 'wheels locked-area' }, [gfx.wheel(110, 'Shadows'), gfx.wheel(110, 'Highlights')]));
    sec.body.appendChild(lockedNote());
    return sec.el;
  }

  const KEY_PRESETS = [
    { name: 'Red', c: [1, 0, 0] }, { name: 'Yellow', c: [1, 1, 0] }, { name: 'Green', c: [0, 1, 0] },
    { name: 'Cyan', c: [0, 1, 1] }, { name: 'Blue', c: [0, 0, 1] }, { name: 'Magenta', c: [1, 0, 1] },
  ];

  function buildHSL() {
    const sec = ui.section('hsl', 'HSL Secondary');
    hookSectionSwitch(sec, 'hslOn', 'HSL Secondary');

    const key = ui.sub('hsl.key', 'Key');
    const drops = ['eyedropper', 'eyedropperPlus', 'eyedropperMinus'].map((n) => {
      const d = h('div', { class: 'eyedropper disabled', html: LC.dom.ICON[n], title: 'Sampling the Program Monitor is not available to plugins' });
      LC.dom.onTap(d, () => status('Premiere 27 does not let plugins sample the Program Monitor. Pick a preset color instead.'));
      return d;
    });
    const keySwatch = h('div', { class: 'wb-swatch' });
    controls.keySet = { update: (r) => { const c = r && r.kind === 'color' ? r.value : null; keySwatch.style.background = c ? 'rgb(' + [c.r, c.g, c.b].map((x) => Math.round(x * 255)).join(',') + ')' : 'transparent'; } };
    key.body.appendChild(h('div', { class: 'row ctl' }, [h('div', { class: 'label', text: 'Set color' })].concat(drops, [keySwatch])));
    const sw = h('div', { class: 'swatches' });
    KEY_PRESETS.forEach((p) => {
      const d = h('div', { class: 'swatch', title: p.name, style: { background: 'rgb(' + p.c.map((x) => x * 255).join(',') + ')' } });
      LC.dom.onTap(d, () => setParam('keySet', { r: p.c[0], g: p.c[1], b: p.c[2], a: 1 }, 'end', 'HSL Key Color'));
      sw.appendChild(d);
    });
    key.body.appendChild(h('div', { class: 'row ctl' }, [h('div', { class: 'label', text: '' }), sw]));
    ['H', 'S', 'L'].forEach((k) => {
      key.body.appendChild(h('div', { class: 'hsl-row locked-area' }, [h('div', { class: 'checkbox on' }), h('div', { class: 'ch', text: k }), gfx.keyBar(210, k).canvas]));
    });
    key.body.appendChild(lockedNote());
    const mask = bindCheckbox('Color/Gray', 'showMask', 'Show Mask');
    const modeDD = ui.dropdown([{ label: 'Color/Gray', value: 0 }, { label: 'Color/Black', value: 1 }, { label: 'White/Black', value: 2 }], 0,
      (it) => setParam('maskMode', it.value, 'end', 'Mask Mode'));
    controls.maskMode = { update: (r) => modeDD.set(r && r.kind === 'number' ? Math.round(r.value) : 0) };
    const invert = ui.iconButton('invert', 'Invert Mask', () => {
      const r = rec('invertMask');
      setParam('invertMask', !(r && r.value), 'end', 'Invert Mask');
    });
    controls.invertMask = { update: (r) => invert.classList.toggle('on', !!(r && r.value)) };
    key.body.appendChild(h('div', { class: 'row buttons' }, [mask.el, modeDD.el, h('div', { class: 'grow' }), invert]));
    sec.body.appendChild(key.el);

    const refine = ui.sub('hsl.refine', 'Refine');
    sliders(SLIDERS.refine).forEach((e) => refine.body.appendChild(e));
    sec.body.appendChild(refine.el);

    const corr = ui.sub('hsl.corr', 'Correction');
    corr.body.appendChild(h('div', { class: 'wheels locked-area' }, [gfx.wheel(110, '')]));
    corr.body.appendChild(lockedNote());
    sliders(SLIDERS.hslCorr).forEach((e) => corr.body.appendChild(e));
    sec.body.appendChild(corr.el);
    return sec.el;
  }

  function buildVignette() {
    const sec = ui.section('vignette', 'Vignette');
    hookSectionSwitch(sec, 'vigOn', 'Vignette');
    sliders(SLIDERS.vignette).forEach((e) => sec.body.appendChild(e));
    return sec.el;
  }

  // ---------------------------------------------------------------- header (clip + effect rows)
  function buildHeader() {
    const srcBtn = h('div', { class: 'clip-btn disabled', title: 'Source (master clip) effects are not reachable from plugins in Premiere 27' },
      [icon('source'), h('div', { class: 'name', text: 'Source • (no clips)' })]);
    const seqName = h('div', { class: 'name', text: 'No sequence' });
    const seqBtn = h('div', { class: 'clip-btn active' }, [icon('sequence'), seqName, h('div', { class: 'corner' })]);
    els.srcName = srcBtn.querySelector('.name');
    els.seqName = seqName;

    const fx = h('div', { class: 'fx-glyph', text: 'fx', title: 'Bypass (turns every section of this Lumetri Color off / back on)' });
    LC.dom.onTap(fx, toggleFx);
    els.fx = fx;
    const effectDD = ui.dropdown([], null, (it) => {
      if (it.value === '__add') { addInstance(); return; }
      state.instance = it.value;
      state.instanceName = state.ctx && state.ctx.lumetris[it.value] ? state.ctx.lumetris[it.value].name : null;
      refresh();
    }, { cls: 'grow-dd', placeholder: 'Lumetri Color' });
    els.effectDD = effectDD;
    const resetBtn = ui.iconButton('reset', 'Reset this Lumetri Color', resetEffect);
    return [
      h('div', { class: 'clip-row' }, [srcBtn, seqBtn]),
      h('div', { class: 'effect-row' }, [fx, effectDD.el, resetBtn]),
    ];
  }

  async function addInstance() {
    const c = state.ctx;
    if (!c || c.state !== 'ok') { status('Select a clip in the timeline first.'); return; }
    try {
      await host.addLumetri(c);
      await refreshNow();
      state.instance = Math.max(0, state.ctx.lumetris.length - 1);
      await refreshNow();
      status('Added Lumetri Color');
    } catch (e) { status('Could not add Lumetri Color: ' + msg(e)); }
  }

  function resetEffect() {
    if (!state.recs) return;
    const v = Object.assign({}, DEFAULTS);
    SECTION_KEYS.forEach((k) => { v[k] = true; });
    setMany(v, 'Reset Lumetri Color');
  }

  function toggleFx() {
    if (!state.recs) return;
    const allOff = SECTION_KEYS.every((k) => { const r = rec(k); return r && r.kind === 'bool' && !r.value; });
    if (!allOff) {
      state.fxSaved = {};
      SECTION_KEYS.forEach((k) => { const r = rec(k); state.fxSaved[k] = r ? !!r.value : true; });
      const v = {};
      SECTION_KEYS.forEach((k) => { v[k] = false; });
      setMany(v, 'Bypass Lumetri Color');
    } else {
      const v = {};
      SECTION_KEYS.forEach((k) => { v[k] = state.fxSaved ? state.fxSaved[k] : true; });
      setMany(v, 'Enable Lumetri Color');
    }
  }

  // ---------------------------------------------------------------- settings page
  function buildSettings() {
    const follow = ui.checkbox('Follow the playhead when no clip is selected', ui.store.get('followPlayhead', true), (on) => { ui.store.set('followPlayhead', on); refresh(); });
    return h('div', { class: 'page settings' }, [
      h('div', { class: 'scroller' }, [
        h('div', { class: 'settings-item' }, [h('b', { text: 'Classic Color' }), h('span', { text: 'Lumetri Color controls in the Premiere 26 layout.' })]),
        follow.el,
        h('div', { class: 'settings-item' }, [h('b', { text: 'Color management' })]),
        h('div', { class: 'settings-note', text: 'In Premiere 27 the source and sequence color settings that used to live on this tab are in Window ▸ Color Management.' }),
        h('div', { class: 'settings-item' }, [h('b', { text: 'Not available to plugins' })]),
        h('div', { class: 'settings-note', text: 'Curves, color wheels, the HSL key ranges, the creative tint wheels, eyedroppers, Browse for LUTs, Comparison View and Apply Match. These stay in Properties ▸ Lumetri Color.' }),
      ]),
    ]);
  }

  // ---------------------------------------------------------------- refresh from Premiere
  function setEditVisible(show, text, withAdd) {
    els.sections.style.display = show ? '' : 'none';
    els.empty.classList.toggle('show', !show);
    els.emptyText.textContent = text || '';
    els.emptyAdd.el.style.display = withAdd ? '' : 'none';
  }

  async function applyContext(ctx) {
    state.ctx = ctx;
    if (ctx.state !== 'ok') state.recs = null;
    if (ctx.state !== 'ok' && ctx.state !== 'noClip') state.lastSeq = null;
    const seqLabel = ctx.sequenceName || 'No sequence';
    els.seqName.textContent = seqLabel + ' • ' + (ctx.clipName || '(no clips)');
    els.srcName.textContent = 'Source • ' + (ctx.clipName || '(no clips)');

    if (ctx.state === 'noHost') { setEditVisible(false, 'Classic Color runs inside Premiere Pro 27.'); return; }
    if (ctx.state === 'noProject') { setEditVisible(false, 'Open a project to start.'); return; }
    if (ctx.state === 'noSequence') { setEditVisible(false, 'Open a sequence to start.'); return; }

    // follow track changes of the current sequence
    if (ctx.sequence && state.lastSeq !== ctx.sequence.guid) {
      state.lastSeq = ctx.sequence.guid;
      if (state.unsubTracks) state.unsubTracks();
      state.unsubTracks = await host.listenTracks(ctx.sequence, refreshSoon);
    }
    if (ctx.state === 'noClip') { setEditVisible(false, 'Select a clip in the timeline, or park the playhead over one.'); return; }

    // effect instances
    const items = ctx.lumetris.map((L, i) => ({ label: L.name, value: i }));
    if (state.instanceName) {
      const byName = ctx.lumetris.findIndex((L) => L.name === state.instanceName);
      if (byName >= 0) state.instance = byName;
    }
    if (state.instance >= ctx.lumetris.length) state.instance = 0;
    items.push({ sep: true }, { label: 'Add Lumetri Color Effect', value: '__add', action: true });
    els.effectDD.setItems(items, ctx.lumetris.length ? state.instance : null);
    setEditVisible(true);

    const L = ctx.lumetris[state.instance];
    state.recs = L ? await host.readParams(L.component, ctx) : null;
    if (Date.now() < state.dragUntil) return; // do not fight an active drag
    Object.keys(controls).forEach((k) => { try { controls[k].update(rec(k)); } catch (e) { /* keep going */ } });
    const allOff = state.recs && SECTION_KEYS.every((k) => { const r = rec(k); return r && r.kind === 'bool' && !r.value; });
    els.fx.classList.toggle('off', !!allOff);
    showContextStatus();
  }

  async function refreshNow() {
    const ctx = await host.getContext();
    if (ctx.state === 'ok' && ctx.viaPlayhead && !ui.store.get('followPlayhead', true)) {
      await applyContext({ state: 'noClip', project: ctx.project, sequence: ctx.sequence, sequenceName: ctx.sequenceName, player: ctx.player });
      return;
    }
    await applyContext(ctx);
  }

  async function refresh() {
    if (state.refreshing) { state.pending = true; return; }
    state.refreshing = true;
    try {
      do { state.pending = false; await refreshNow(); } while (state.pending);
    } catch (e) { status('Error: ' + msg(e), true); }
    state.refreshing = false;
  }
  let soonTimer = null;
  function refreshSoon() { clearTimeout(soonTimer); soonTimer = setTimeout(refresh, 120); }

  async function pollPlayer() {
    const c = state.ctx;
    if (!c || !c.sequence || state.refreshing || Date.now() < state.dragUntil) return;
    try {
      const pos = await c.sequence.getPlayerPosition();
      const s = pos ? pos.seconds : null;
      if (s !== state.lastPlayer) {
        state.lastPlayer = s;
        const keyframed = state.recs && state.recs.some((r) => r.timeVarying);
        if (c.viaPlayhead || c.state !== 'ok' || keyframed) refresh();
      }
    } catch (e) { /* sequence closed; events will refresh */ }
  }

  // ---------------------------------------------------------------- mount
  function mount(root) {
    root.innerHTML = '';
    els = {};
    Object.keys(controls).forEach((k) => delete controls[k]);

    const tabEdit = h('div', { class: 'tab active', text: 'Edit' });
    const tabSettings = h('div', { class: 'tab', text: 'Settings' });
    const editPage = h('div', { class: 'page active' });
    const settingsPage = buildSettings();
    const show = (edit) => {
      tabEdit.classList.toggle('active', edit); tabSettings.classList.toggle('active', !edit);
      editPage.classList.toggle('active', edit); settingsPage.classList.toggle('active', !edit);
      if (edit) setTimeout(gfx.repaint, 30);
    };
    LC.dom.onTap(tabEdit, () => show(true));
    LC.dom.onTap(tabSettings, () => show(false));

    els.sections = h('div', { class: 'scroller' }, [buildBasic(), buildCreative(), buildCurves(), buildWheels(), buildHSL(), buildVignette()]);
    els.emptyText = h('div', { text: '' });
    els.emptyAdd = ui.button('Add Lumetri Color', {}, addInstance);
    els.empty = h('div', { class: 'empty' }, [els.emptyText, els.emptyAdd.el]);
    buildHeader().forEach((e) => editPage.appendChild(e));
    editPage.appendChild(els.sections);
    editPage.appendChild(els.empty);
    els.status = h('div', { class: 'status', text: '' });

    root.appendChild(h('div', { class: 'tabs' }, [tabEdit, tabSettings]));
    root.appendChild(editPage);
    root.appendChild(settingsPage);
    root.appendChild(els.status);

    state.unsubGlobal = host.listen(refreshSoon);
    setTimeout(gfx.repaint, 60);
    onShow();
  }

  function onShow() {
    setTimeout(gfx.repaint, 60);
    if (!state.poll) state.poll = setInterval(pollPlayer, 350);
    refresh();
  }
  function onHide() {
    if (state.poll) { clearInterval(state.poll); state.poll = null; }
  }

  LC.app = { mount, onShow, onHide, refresh, _state: state };
})();
