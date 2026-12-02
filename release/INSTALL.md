# Classic Color for Premiere Pro 27

A docked panel with the Premiere Pro 26 Lumetri Color layout. It drives Premiere's own
Lumetri Color effect, so a grade made here renders exactly like one made in Properties.

## Install

1. Quit Premiere Pro.
2. Double-click `com.classiccolor.panel_premierepro.ccx`. Creative Cloud installs it.
   If double-clicking does nothing, run this in Terminal (from the folder that holds the file):

   ```
   "/Library/Application Support/Adobe/Adobe Desktop Common/RemoteComponents/UPI/UnifiedPluginInstallerAgent/UnifiedPluginInstallerAgent.app/Contents/MacOS/UnifiedPluginInstallerAgent" --install "$PWD/com.classiccolor.panel_premierepro.ccx"
   ```
3. Start Premiere Pro, open **Window ▸ UXP Plugins ▸ Classic Color** and dock it where the old
   Lumetri Color panel used to be. Save the workspace.

To remove it: **Window ▸ Extensions / Plugins** in Creative Cloud, or run the same installer with
`--remove "Classic Color"`.

## How it works

- It edits the selected clip, or the top clip under the playhead when nothing is selected
  (switch that off on the **Settings** tab).
- Touching any control on a clip without Lumetri Color adds the effect first.
- Several Lumetri Color effects on one clip: pick one in the effect menu, or add another there.
- Keyframed values get a keyframe at the playhead.
- Each change is one undo step named "Classic Color: …". Dragging a slider makes a few steps.

## What Premiere 27 does not let plugins do

Shown in place but greyed out, with a note pointing to **Properties ▸ Lumetri Color**:

- RGB Curves and the five Hue Saturation curves (the switches do work)
- The three color wheels, the Creative shadow/highlight tint wheels and the HSL correction wheel
- The HSL key ranges (H/S/L bars). The preset key colours are stored, but the key ranges can't be read
- Eyedroppers (plugins cannot sample the Program Monitor)
- Choosing an Input LUT or a Look. Both menus show what is set on the clip, by name, but pick them in
  **Effect Controls ▸ Lumetri Color**. When a plugin sets a Look, Premiere 27 shows the name that was chosen
  but renders a different Look. Picking it in Premiere's own menu applies the right one. Input LUT is locked
  for the same reason. The reset icon leaves both as they are.
- Browse… for your own LUT or Look files, Comparison View and Apply Match
- The Source (master clip) tab
- A true fx bypass: the **fx** button turns every section off and back on instead

The names shown for Input LUT and Look match the LUTs that ship with Premiere 27. LUTs you added to
Premiere's custom LUT folders join that list and can shift the names shown after them.

Classic Color is MIT licensed and not affiliated with or endorsed by Adobe. Adobe, Premiere Pro and Lumetri
are trademarks of Adobe in the United States and/or other countries.
