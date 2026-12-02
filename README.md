# Classic Color

A docked UXP panel for Premiere Pro 27 with the Premiere Pro 26 Lumetri Color panel layout. It drives
Premiere's own Lumetri Color effect, so a grade made here renders exactly like one made in Properties.

- Editors: install `release/com.classiccolor.panel_premierepro.ccx`. See [release/INSTALL.md](release/INSTALL.md),
  which also lists the parts of Lumetri Color that Premiere 27 keeps from plugins.
- Plugin id `com.classiccolor.panel`, manifest v5, Premiere Pro 27.0 or later.

## Build

```sh
./tools/package.sh          # release build -> dist/com.classiccolor.panel_premierepro.ccx
./tools/package.sh dev      # dev build with src/probe.js -> dist/com.classiccolor.panel_premierepro-dev.ccx
./tools/install.sh dist/com.classiccolor.panel_premierepro.ccx   # reinstall into Premiere (hot-reloads)
```

The dev build runs `src/probe.js` on load. It writes to Lumetri Color only in a project whose name starts
with `cc-test`.

## Layout

- `src/params.js`: Lumetri Color parameter indices, slider ranges, Input LUT and Look names
- `src/host.js`: reads and writes the effect through Premiere's UXP API
- `src/app.js`: the panel (sections, controls, refresh)
- `src/ui/`: DOM helpers, widgets and the canvas drawings for wheels and curves

## Licence

[MIT](LICENSE), Copyright (c) 2026 Studio Fabi.

Classic Color is an independent project, not affiliated with or endorsed by Adobe. Adobe, Premiere Pro and
Lumetri are trademarks of Adobe in the United States and/or other countries, and are used here only to say
what the panel works with. No Adobe files are included: the Look and Input LUT names refer to the LUTs that
ship with Premiere Pro.
