/*
 * Premiere bridge: finds the target clip and its Lumetri Color effects, reads every parameter,
 * writes values as single undo steps, and reports changes made elsewhere.
 * In a plain browser (no `premierepro` module) LC.host stays unavailable and the mock in tools/ is used.
 */
(function () {
  const LC = (window.LC = window.LC || {});

  let ppro = null;
  try { ppro = require('premierepro'); } catch (e) { ppro = null; }

  const isLumetri = (matchName, displayName) =>
    /lumetri/i.test(matchName || '') || /lumetri/i.test(displayName || '');

  // ---------- value normalisation ----------
  function normalise(v) {
    if (v == null) return { kind: 'none', value: null };
    if (ppro && ppro.Color && v instanceof ppro.Color) {
      return { kind: 'color', value: { r: v.red, g: v.green, b: v.blue, a: v.alpha } };
    }
    if (ppro && ppro.PointKeyframe && v instanceof ppro.PointKeyframe) {
      const p = v.value && v.value.value;
      return { kind: 'point', value: Array.isArray(p) ? p : p ? [p.x, p.y] : null };
    }
    let raw = v;
    if (typeof v === 'object' && 'value' in v) {
      raw = v.value;
      if (raw && typeof raw === 'object' && 'value' in raw) raw = raw.value;
    }
    if (Array.isArray(raw)) return { kind: 'point', value: raw };
    if (raw && typeof raw === 'object' && 'red' in raw) {
      return { kind: 'color', value: { r: raw.red, g: raw.green, b: raw.blue, a: raw.alpha } };
    }
    const t = typeof raw;
    if (t === 'number') return { kind: 'number', value: raw };
    if (t === 'boolean') return { kind: 'bool', value: raw };
    if (t === 'string') return { kind: 'string', value: raw };
    return { kind: 'opaque', value: null };
  }

  function toHostValue(kind, value) {
    if (kind === 'color') return new ppro.Color(value.r, value.g, value.b, value.a == null ? 1 : value.a);
    if (kind === 'point') return new ppro.PointF(value[0], value[1]);
    if (kind === 'number') return Number(value);
    if (kind === 'bool') return !!value;
    return value;
  }

  // ---------- context discovery ----------
  async function topClipAtTime(sequence, time) {
    const count = await sequence.getVideoTrackCount();
    for (let t = count - 1; t >= 0; t--) {
      const track = await sequence.getVideoTrack(t);
      if (!track) continue;
      let items = [];
      try { items = track.getTrackItems(ppro.Constants.TrackItemType.CLIP, false) || []; } catch (e) { items = []; }
      for (const it of items) {
        const s = await it.getStartTime();
        const en = await it.getEndTime();
        if (time.seconds >= s.seconds && time.seconds < en.seconds) {
          if (await it.isDisabled()) continue;
          return { item: it, trackIndex: t };
        }
      }
    }
    return null;
  }

  /**
   * Returns {state, project, sequence, clip, clipName, sequenceName, lumetris:[{component, index, name}]}.
   * state: 'noHost' | 'noProject' | 'noSequence' | 'noClip' | 'ok'
   */
  async function getContext() {
    if (!ppro) return { state: 'noHost' };
    const project = await ppro.Project.getActiveProject();
    if (!project) return { state: 'noProject' };
    const sequence = await project.getActiveSequence();
    if (!sequence) return { state: 'noSequence', project };
    const sequenceName = sequence.name || (sequence.getName ? await sequence.getName() : 'Sequence');
    const player = await sequence.getPlayerPosition();

    let clip = null, viaPlayhead = false;
    const sel = await sequence.getSelection();
    const picked = sel ? (await sel.getTrackItems()).filter((i) => i instanceof ppro.VideoClipTrackItem) : [];
    if (picked.length) clip = picked[0];
    else {
      const hit = await topClipAtTime(sequence, player);
      if (hit) { clip = hit.item; viaPlayhead = true; }
    }
    if (!clip) return { state: 'noClip', project, sequence, sequenceName, player };

    const clipName = await clip.getName();
    const chain = await clip.getComponentChain();
    const lumetris = [];
    const n = chain.getComponentCount();
    for (let i = 0; i < n; i++) {
      const c = chain.getComponentAtIndex(i);
      const mn = await c.getMatchName();
      const dn = await c.getDisplayName();
      if (isLumetri(mn, dn)) {
        let inst = dn;
        if (c.getInstanceName) { try { inst = (await c.getInstanceName()) || dn; } catch (e) { /* older builds */ } }
        lumetris.push({ component: c, index: i, matchName: mn, name: inst });
      }
    }
    const clipStart = await clip.getStartTime();
    const clipIn = await clip.getInPoint();
    return {
      state: 'ok', project, sequence, sequenceName, clip, clipName, chain, lumetris,
      selectedCount: picked.length, viaPlayhead, player, clipStart, clipIn,
    };
  }

  /** Clip-relative time for keyframe reads/writes (player - clip start + in point). */
  function clipTime(ctx) {
    if (!ctx || !ctx.player || !ctx.clipStart) return null;
    const secs = ctx.player.seconds - ctx.clipStart.seconds + (ctx.clipIn ? ctx.clipIn.seconds : 0);
    return ppro.TickTime.createWithSeconds(Math.max(0, secs));
  }

  /** Reads every param of a component: [{index, name, kind, value, timeVarying, param}] */
  async function readParams(component, ctx) {
    const out = [];
    const n = component.getParamCount();
    const t = clipTime(ctx);
    for (let i = 0; i < n; i++) {
      const p = component.getParam(i);
      const rec = { index: i, name: p.displayName, kind: 'opaque', value: null, timeVarying: false, param: p };
      try { rec.timeVarying = !!p.isTimeVarying(); } catch (e) { /* ignore */ }
      try {
        const v = rec.timeVarying && t ? await p.getValueAtTime(t) : await p.getStartValue();
        Object.assign(rec, normalise(v));
      } catch (e) {
        rec.kind = 'opaque';
        rec.error = String(e && e.message ? e.message : e);
      }
      out.push(rec);
    }
    return out;
  }

  /**
   * Write several params in one undo step.
   * changes: [{rec, value}] where rec comes from readParams. Keyframed params get a keyframe at the playhead.
   */
  function write(ctx, changes, undoName) {
    if (!ppro || !ctx || !ctx.project || !changes.length) return false;
    const project = ctx.project;
    const t = clipTime(ctx);
    let ok = false, err = null;
    try {
      project.lockedAccess(() => {
        ok = project.executeTransaction((ca) => {
          for (const ch of changes) {
            const kf = ch.rec.param.createKeyframe(toHostValue(ch.rec.kind, ch.value));
            if (ch.rec.timeVarying && t) {
              kf.position = t;
              ca.addAction(ch.rec.param.createAddKeyframeAction(kf));
            } else {
              ca.addAction(ch.rec.param.createSetValueAction(kf, true));
            }
          }
        }, undoName || 'Classic Color');
      });
    } catch (e) { err = e; }
    if (err) throw err;
    for (const ch of changes) ch.rec.value = ch.value;
    return ok;
  }

  async function addLumetri(ctx) {
    const names = await ppro.VideoFilterFactory.getMatchNames();
    let display = [];
    try { display = await ppro.VideoFilterFactory.getDisplayNames(); } catch (e) { /* optional */ }
    const byDisplay = display.findIndex((d) => /^lumetri color$/i.test(d));
    const match = (byDisplay >= 0 && names[byDisplay]) ||
      names.find((n) => n === 'AE.ADBE Lumetri') ||
      names.find((n) => /lumetri/i.test(n));
    if (!match) throw new Error('Lumetri Color effect not found in this Premiere build');
    const comp = await ppro.VideoFilterFactory.createComponent(match);
    let ok = false;
    ctx.project.lockedAccess(() => {
      ok = ctx.project.executeTransaction((ca) => {
        ca.addAction(ctx.chain.createAppendComponentAction(comp));
      }, 'Add Lumetri Color');
    });
    return ok;
  }

  /** Subscribe to the events that should refresh the panel. Returns an unsubscribe fn. */
  function listen(onChange) {
    if (!ppro || !ppro.EventManager) return () => {};
    const C = ppro.Constants || {};
    const subs = [];
    const add = (name) => {
      if (!name) return;
      try { ppro.EventManager.addGlobalEventListener(name, onChange); subs.push(name); } catch (e) { /* not in this build */ }
    };
    if (C.SequenceEvent) { add(C.SequenceEvent.SELECTION_CHANGED); add(C.SequenceEvent.ACTIVATED); add(C.SequenceEvent.CLOSED); }
    if (C.ProjectEvent) { add(C.ProjectEvent.OPENED); add(C.ProjectEvent.CLOSED); add(C.ProjectEvent.ACTIVATED); add(C.ProjectEvent.DIRTY); }
    return () => subs.forEach((n) => { try { ppro.EventManager.removeGlobalEventListener(n, onChange); } catch (e) { /* ignore */ } });
  }

  /** Track-level change events (fires when effects/params change in Effect Controls / Properties). */
  async function listenTracks(sequence, onChange) {
    if (!ppro || !sequence) return () => {};
    const C = ppro.Constants || {};
    const ev = C.VideoTrackEvent && C.VideoTrackEvent.TRACK_CHANGED;
    if (!ev) return () => {};
    const tracks = [];
    const count = await sequence.getVideoTrackCount();
    for (let i = 0; i < count; i++) {
      const tr = await sequence.getVideoTrack(i);
      try { ppro.EventManager.addEventListener(tr, ev, onChange); tracks.push(tr); } catch (e) { /* ignore */ }
    }
    return () => tracks.forEach((tr) => { try { ppro.EventManager.removeEventListener(tr, ev, onChange); } catch (e) { /* ignore */ } });
  }

  async function saveJSON(name, data) {
    try {
      const fs = require('uxp').storage.localFileSystem;
      const folder = await fs.getDataFolder();
      const f = await folder.createFile(name, { overwrite: true });
      await f.write(JSON.stringify(data, null, 2));
      return f.nativePath;
    } catch (e) { return null; }
  }

  LC.host = {
    available: !!ppro,
    ppro,
    getContext, readParams, write, addLumetri, listen, listenTracks, saveJSON, clipTime, normalise,
  };
})();
