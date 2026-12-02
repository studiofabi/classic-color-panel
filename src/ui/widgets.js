/* Basic controls styled like the Premiere 26 Lumetri panel: slider row, switch, dropdown, checkbox, sections. */
(function () {
  const LC = (window.LC = window.LC || {});
  const { h, clamp, drag, onPress, onDouble, fmt, icon, ICON } = LC.dom;

  const TRACKS = {
    temp: ['#3b78dc', '#e49a33'],
    tint: ['#3fbf45', '#c947c9'],
  };

  /**
   * Slider row: label | track+thumb | hot-text value.
   * opts: {label, min, max, def, decimals, track, step, indent, onChange(v, phase)}
   * phase is 'drag' while dragging/scrubbing and 'end' on release / typed commit / reset.
   */
  function slider(opts) {
    const min = opts.min, max = opts.max, def = opts.def != null ? opts.def : 0;
    const dec = opts.decimals != null ? opts.decimals : 1;
    let value = def, enabled = true;

    const thumb = h('div', { class: 'thumb' });
    const track = h('div', { class: 'slider' });
    if (opts.track && TRACKS[opts.track]) {
      const mid = ((def - min) / (max - min)) * 100;
      track.appendChild(h('div', { class: 'track', style: { right: (100 - mid) + '%', background: TRACKS[opts.track][0] } }));
      track.appendChild(h('div', { class: 'track', style: { left: mid + '%', background: TRACKS[opts.track][1] } }));
    } else {
      track.appendChild(h('div', { class: 'track' }));
    }
    track.appendChild(thumb);

    const valueEl = h('div', { class: 'value' });
    const labelEl = h('div', { class: 'label', text: opts.label });
    const row = h('div', { class: 'row ctl' + (opts.indent ? ' indent' : '') }, [labelEl, track, valueEl]);

    function render() {
      const p = (value - min) / (max - min);
      thumb.style.left = clamp(p, 0, 1) * 100 + '%';
      valueEl.textContent = fmt(value, dec);
    }
    function emit(v, phase) {
      v = clamp(v, min, max);
      const q = Math.pow(10, dec);
      v = Math.round(v * q) / q;
      if (v === value && phase !== 'end') return;
      value = v;
      render();
      opts.onChange && opts.onChange(value, phase);
    }

    // Track: click jumps the thumb there, then drags.
    onPress(track, (e) => {
      if (!enabled) return;
      const r = track.getBoundingClientRect();
      const toVal = (cx) => min + clamp((cx - r.left) / r.width, 0, 1) * (max - min);
      emit(toVal(e.clientX), 'drag');
      drag(e, (ev) => emit(toVal(ev.clientX), 'drag'), () => emit(value, 'end'));
    });
    onDouble(track, () => enabled && emit(def, 'end'));
    onDouble(labelEl, () => enabled && emit(def, 'end'));

    // Hot text: horizontal scrub; plain click opens a text field.
    onPress(valueEl, (e) => {
      if (!enabled) return;
      const start = value;
      const perPx = opts.step || (max - min) / 200;
      drag(e, (ev, dx) => {
        let k = perPx;
        if (ev.shiftKey) k *= 10;
        if (ev.metaKey || ev.ctrlKey) k /= 10;
        emit(start + dx * k, 'drag');
      }, (ev, moved) => {
        if (moved) emit(value, 'end');
        else beginEdit();
      });
    });

    function beginEdit() {
      const input = h('input', { class: 'value-input', type: 'text', value: fmt(value, dec) });
      row.replaceChild(input, valueEl);
      input.focus();
      input.select && input.select();
      let done = false;
      function finish(commit) {
        if (done) return;
        done = true;
        const n = parseFloat(input.value);
        if (input.parentNode) row.replaceChild(valueEl, input);
        if (commit && !isNaN(n)) emit(n, 'end');
      }
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') finish(true);
        else if (ev.key === 'Escape') finish(false);
      });
      input.addEventListener('blur', () => finish(true));
    }

    render();
    return {
      el: row,
      get value() { return value; },
      set(v) { value = clamp(Number(v), min, max); render(); },
      setEnabled(b) { enabled = !!b; row.classList.toggle('disabled', !enabled); },
      setLabel(t) { labelEl.textContent = t; },
    };
  }

  function toggleSwitch(on, onChange) {
    let state = !!on;
    const el = h('div', { class: 'switch' + (state ? ' on' : '') }, h('div', { class: 'knob' }));
    LC.dom.onTap(el, (e) => {
      e.stopPropagation();
      state = !state;
      el.classList.toggle('on', state);
      onChange && onChange(state);
    });
    return { el, get on() { return state; }, set(v) { state = !!v; el.classList.toggle('on', state); } };
  }

  function checkbox(label, on, onChange) {
    let state = !!on;
    const box = h('div', { class: 'checkbox' + (state ? ' on' : '') });
    const el = h('div', { class: 'row ctl', style: { cursor: 'default' } }, [box, h('span', { text: label })]);
    LC.dom.onTap(el, () => {
      state = !state;
      box.classList.toggle('on', state);
      onChange && onChange(state);
    });
    return { el, box, get on() { return state; }, set(v) { state = !!v; box.classList.toggle('on', state); } };
  }

  // ---- dropdown with a custom menu (native pickers would not match the panel look) ----
  let openMenu = null;
  function closeMenu() {
    if (openMenu) { openMenu.remove(); openMenu = null; }
  }
  document.addEventListener('PointerEvent' in window ? 'pointerdown' : 'mousedown', (e) => {
    if (openMenu && !openMenu.contains(e.target) && !(openMenu._owner && openMenu._owner.contains(e.target))) closeMenu();
  }, true);

  /** items: [{label, value} | {sep:true}] ; onSelect(item) */
  function dropdown(items, selected, onSelect, opts) {
    opts = opts || {};
    let list = items.slice();
    let current = selected;
    const labelEl = h('div', { class: 'dd-label' });
    const arrow = h('div', { class: 'dd-arrow', html: ICON.ddArrow });
    const el = h('div', { class: 'dropdown' + (opts.cls ? ' ' + opts.cls : '') }, [labelEl, arrow]);
    let enabled = true;

    function render() {
      const it = list.find((i) => !i.sep && i.value === current);
      labelEl.textContent = it ? it.label : (opts.placeholder || '');
    }
    LC.dom.onTap(el, (e) => {
      e.stopPropagation();
      if (!enabled) return;
      if (openMenu) { closeMenu(); return; }
      const root = document.getElementById('app') || document.body;
      const r = el.getBoundingClientRect();
      const rr = root.getBoundingClientRect();
      const menu = h('div', { class: 'menu' });
      list.forEach((it) => {
        if (it.sep) { menu.appendChild(h('div', { class: 'sep' })); return; }
        const mi = h('div', { class: 'mi' + (it.value === current ? ' checked' : '') + (it.disabled ? ' disabled' : ''), text: it.label, title: it.title || null });
        LC.dom.onTap(mi, (ev) => {
          ev.stopPropagation();
          if (it.disabled) return;
          closeMenu();
          if (!it.action) { current = it.value; render(); }
          onSelect && onSelect(it);
        });
        menu.appendChild(mi);
      });
      menu.style.left = (r.left - rr.left) + 'px';
      menu.style.top = (r.bottom - rr.top + 2) + 'px';
      menu.style.minWidth = r.width + 'px';
      root.appendChild(menu);
      menu._owner = el;
      openMenu = menu;
    });
    render();
    return {
      el,
      get value() { return current; },
      set(v) { current = v; render(); },
      setItems(nl, sel) { list = nl.slice(); if (sel !== undefined) current = sel; render(); },
      setEnabled(b) { enabled = !!b; el.classList.toggle('disabled', !enabled); },
    };
  }

  function button(label, opts, onClick) {
    opts = opts || {};
    const el = h('div', { class: 'btn' + (opts.pill ? ' pill' : '') + (opts.disabled ? ' disabled' : '') }, [
      opts.icon ? icon(opts.icon) : null,
      h('span', { text: label }),
    ]);
    let enabled = !opts.disabled;
    LC.dom.onTap(el, (e) => { e.stopPropagation(); if (enabled && onClick) onClick(e); });
    return { el, setEnabled(b) { enabled = !!b; el.classList.toggle('disabled', !enabled); } };
  }

  function iconButton(iconName, title, onClick, cls) {
    const el = h('div', { class: 'icon-btn' + (cls ? ' ' + cls : ''), title: title || '', html: ICON[iconName] || iconName });
    LC.dom.onTap(el, (e) => { e.stopPropagation(); onClick && onClick(e); });
    return el;
  }

  const store = {
    get(k, d) { try { const v = localStorage.getItem('cc.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('cc.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } },
  };

  /** Top-level collapsible section with an enable switch. */
  function section(id, title, opts) {
    opts = opts || {};
    const chev = h('div', { class: 'chev' });
    const sw = opts.noSwitch ? null : toggleSwitch(true, (on) => {
      el.classList.toggle('disabled', !on);
      opts.onToggle && opts.onToggle(on);
    });
    const head = h('div', { class: 'section-head' }, [chev, h('div', { class: 'section-title', text: title }), sw ? sw.el : null]);
    const body = h('div', { class: 'section-body' });
    const el = h('div', { class: 'section', 'data-id': id }, [head, body]);
    function setOpen(o) {
      el.classList.toggle('open', o);
      chev.innerHTML = o ? ICON.chevDown : ICON.chevRight;
      store.set('open.' + id, o);
      if (o && opts.onOpen) opts.onOpen();
      if (o && LC.gfx) setTimeout(LC.gfx.repaint, 30);
    }
    LC.dom.onTap(head, () => setOpen(!el.classList.contains('open')));
    setOpen(store.get('open.' + id, !!opts.open));
    return {
      el, body,
      setEnabled(on) { if (sw) sw.set(on); el.classList.toggle('disabled', !on); },
      isOpen() { return el.classList.contains('open'); },
      setOpen,
      switch: sw,
    };
  }

  /** Nested collapsible group ("Color", "Light", "Adjustments", "Key", ...). */
  function sub(id, title, opts) {
    opts = opts || {};
    const chev = h('div', { class: 'chev' });
    const sw = opts.withSwitch ? toggleSwitch(true, (on) => { el.classList.toggle('disabled', !on); opts.onToggle && opts.onToggle(on); }) : null;
    const head = h('div', { class: 'sub-head' }, [chev, h('div', { class: 'sub-title', text: title }), sw ? sw.el : null]);
    const body = h('div', { class: 'sub-body' });
    const el = h('div', { class: 'sub', 'data-id': id }, [head, body]);
    function setOpen(o) {
      el.classList.toggle('open', o);
      chev.innerHTML = o ? ICON.chevDown : ICON.chevRight;
      store.set('open.' + id, o);
      if (o && opts.onOpen) opts.onOpen();
      if (o && LC.gfx) setTimeout(LC.gfx.repaint, 30);
    }
    LC.dom.onTap(head, () => setOpen(!el.classList.contains('open')));
    setOpen(store.get('open.' + id, opts.open !== false));
    return { el, body, setOpen, switch: sw, setEnabled(on) { if (sw) sw.set(on); el.classList.toggle('disabled', !on); } };
  }

  LC.ui = Object.assign(LC.ui || {}, { slider, toggleSwitch, checkbox, dropdown, closeMenu, button, iconButton, section, sub, store });
})();
