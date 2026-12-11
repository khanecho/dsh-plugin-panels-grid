# @khanecho/dsh-plugin-panels-grid

[![ci](https://github.com/khanecho/dsh-plugin-panels-grid/actions/workflows/ci.yml/badge.svg)](https://github.com/khanecho/dsh-plugin-panels-grid/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![DeepSeek Harness](https://img.shields.io/badge/DeepSeek%20Harness-dsh--plugin-5B5BD6)](https://github.com/deepseek-ai/deepseek-harness)
[![node](https://img.shields.io/badge/node-%3E%3D22-339933)](package.json)
[![GitHub stars](https://img.shields.io/github/stars/khanecho/dsh-plugin-panels-grid?style=social)](https://github.com/khanecho/dsh-plugin-panels-grid/stargazers)

**Sidebar panel grid for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).**
It turns the vertical stack of global panel buttons in the left sidebar into a
resizable **X×Y grid** with a drag & drop **edit** mode and a **settings** panel —
so third-party panels stop eating the workspace list.

DeepSeek Harness renders every global panel as its own row in `sidebar.panellist`:
Plugins, Automation tasks, Task Board, MCP connector, Context Insights, and every
third-party panel a user installs. Each row is `min-height: 36px`, so the stack
grows downwards and squeezes the workspace/session list — with five panels the
list loses ~200px of height.

This plugin collects those buttons into a grid: **5 panels in a 2-column grid take
3 rows (110px) instead of 5 rows (200px)**, and the workspace list gets that space
back. Measured in a live browser: the workspace region grew from 186px to 262px.

<img src="docs/grid.png" alt="Panels grid in the sidebar: five panel buttons arranged in a two-column grid, with the workspace list below" width="340">

## Features

- **A grid of X×Y slots.** Default 2 columns × 5 rows. Panels are placed
  automatically in registration order; every panel keeps its own icon, its own
  click behaviour and its active highlight.
- **Clicking the open panel returns to the conversation.** The tile of the panel
  that is currently in the main column is a toggle: the first click opens it, the
  second one puts the main column back to the conversation you came from
  (`activePanelId = null`). Same for a panel opened from the tray and for
  Enter/Space on a focused tile.
- **Edit mode** — the pencil button to the right of the grid. Tiles become
  draggable (HTML5 drag & drop), an empty slot accepts a drop, and every tile gets
  a small **×** to take the panel out of the grid. The full X×Y canvas is visible
  while editing.
- **Resize by dragging an edge.** In edit mode the right edge changes the number
  of columns and the bottom edge changes the number of rows.
- **Settings panel** — the sliders button, organised into six collapsible groups:
  **Grid** (columns, rows, row height, gap, the horizontal and vertical alignment
  of the icon + label pair, label text size and icon size — separate, with an optional
  link that moves both by the same amount — labels under the icons and their wrapping,
  compact mode,
  hiding the native “New Session” button, keeping the grid in place), **Spacing** (the two insets, plus a
  *Match top* chip when they differ), **Control column** (three gaps: between the
  edit/settings/tray buttons, from the grid to that column, and from the column to
  the sidebar wall), **Glow** (four presets — off, soft, standard,
  strong — over the raw reach and brightness numbers), **Tray** (its columns, max
  rows, row height and gap) and **Placement** (per-panel slot assignment), with a
  layout reset in the footer. Each header shows the current values, so a closed
  group still tells you where it stands, and the open/closed set is remembered per
  browser in its own key — a layout reset leaves it alone.
- **Compact mode** (default on). Outside edit mode the trailing empty rows are not
  drawn — otherwise a 2×5 grid occupies exactly the same 200px as the native list
  and the whole point is lost. Turn it off for a permanent X×Y canvas.
- **Less chrome, on request.** One switch removes the native **New Session**
  button from the expanded sidebar (38px plus its 12px margin) and hands the row
  back to the workspace list. The collapsed rail keeps its icon, so the click
  target does not disappear there; the keyboard shortcut works either way.
- **The grid does not scroll away.** Since 0.2.2 the shell puts the panel list and
  the workspace section into *one* scroll viewport and gives the section a full
  viewport of height, so a filled grid overflowed it and scrolled itself out of
  sight just to show the workspace list in full. The *Keep the grid in place*
  switch (on by default, grid group) removes the reason to scroll instead of
  switching scrolling off: the grid's row takes exactly the band it occupies, the
  workspace section takes the rest of the column, and the section's content adds up
  to its height — so there is nothing left to scroll, while the workspace list keeps
  scrolling with its own scroller. The shell's own mechanism stays in force: if the
  grid is taller than the sidebar (less than 96px left for the workspace list), the
  switch has nothing to work with and native scrolling takes over again.
- **Nothing gets lost — everything else goes to the tray.** A panel that does not
  fit the grid, or that you took out with the tile's `×` or the *Not placed* choice,
  is not gone: it waits in the **tray**. In edit mode a tray item is dragged back
  into a slot; outside edit mode the tray is one click away.
- **A tray button of its own** — the third button in the control column, with an
  inbox glyph and a badge showing how many panels are waiting. It appears only while
  the tray has something in it.
- **The tray opens over the sidebar, not over your work.** It is a floating panel
  as wide as the panel list, anchored under its own row, and — this is the point —
  **it has no set height**: the panel is header plus grid rows, so it grows and
  shrinks with its content and only stops at the window edge. The rest of the
  sidebar stays visible around it instead of being covered by a modal sheet.
- **The grid uses the full sidebar width and its own rhythm.** Since Harness 0.2.2
  the panel row hands its whole inner width to the glyph, so the grid root is a plain
  `width: 100%` (the old `margin: 0 -12px; width: calc(100% + 24px)` compensation is
  gone) and our row drops the row button's horizontal padding — 38px of it on the
  right belonged to the new *unpin* button. The block sits 10px from both sidebar
  edges and fills the row: 259px of a 264px list, where the content-sized glyph used
  to get 183px. Column widths are **whole pixels** — the
  grid measures itself and sets `repeat(N, 112px)` — because `1fr` tracks on a
  fractional sidebar width are fractional too, and the browser then snaps each tile
  edge on its own: the gaps come out 4px / 5px and read as uneven. The three utility
  buttons — edit, settings, tray — are 26×26 with 16px glyphs. The hover glow is
  painted on the block itself (`::before` with the shell's radius and
  `--dsw-alias-interactive-bg-hover`; the row's own hover background is suppressed),
  so hovering covers the whole block plus its **reach** — `glowPad` (0..16, default 6)
  extends it on all four sides, `glowStrength` (0..400, default 100) sets its
  brightness as the fill's **alpha** — the token is a 15%-alpha tint, and
  `rgb(from <token> r g b / calc(alpha × strength))` scales that alpha, so 400% is
  four times denser than the theme's own hover tint (opacity alone would cap at 15%).
  Both sit under *Glow* in the settings panel, with four presets (0px/0%,
  4px/60%, 6px/100%, 10px/250%) on top of the raw numbers. Vertically the same
  row is pulled into a symmetric block: the root eats the row's 7px vertical padding
  and two structural rules drop the neighbours' extra margins in grid mode, leaving
  **4px above and 5px below** with New Session shown — and 5px/5px with it hidden,
  because the block measures the shell header's 16–17px of empty bottom padding and
  lifts itself by it (a ref callback sets `--pg-lift` before the first paint, so the
  sidebar never jumps on load). Before, the same gaps were 11/20 or 12/20. Both
  numbers are settings — **Spacing → Above/Below the grid (px)**, 0..32, default 5/5,
  and `insetTop`/`insetBottom` in the composition entry; equal values keep the block
  centred between the header and the workspace list.
- **The tray has its own grid.** 4 columns by default, its own row height and gap,
  and `trayRows` as the visible-row cap — beyond it the grid scrolls inside the
  panel. All four numbers live in the **Tray** category of the settings panel and
  work as fresh-layout defaults in the composition entry.
- **Stays open while you are in a plugin panel.** Choosing a panel opens it in the
  main column and *keeps the tray at hand* — switching between panels is one click
  each, and a click inside the panel does not dismiss the tray either. It closes when
  you leave the panel (the panel's tile/tray item toggle, or leaving to a session),
  and explicitly by its own button, the `×` or `Escape` (while the settings panel is
  open, `Escape` belongs to it).
- **Collapsed sidebar (rail).** In the rail the grid is replaced by one compact
  3×3 glyph; clicking it expands the sidebar. Native panel icons stay in place.

## Install

### Add-plugin wizard (Web UI)

Open **Settings → Plugins → Add plugin** and paste the spec into
*Package name or address* — the field accepts a package name, a GitHub repository
address, or a local directory path:

```
github:khanecho/dsh-plugin-panels-grid
```

The repository is **private**: this spec works only on a machine that already has
access to it (your SSH key or `gh` login). Without that access the clone fails —
use the local-development route below instead.

<img src="docs/add-plugin.png" alt="The Add plugin dialog: a package name or address field with an Install button" width="520">

Then **reload the page** (F5): the browser half is served from the live loader
row, so a page reload is what picks it up.

### `dsh` CLI

```sh
dsh plugin --profile web add github:khanecho/dsh-plugin-panels-grid

# pinned to a tag: `#<tag>`. No tags exist yet — the publish reset dropped the old
# ones, and the current line is rebuilt from `Initial commit` onward
dsh plugin --profile web add github:khanecho/dsh-plugin-panels-grid#<tag>
```

The wrapper script that ships with a DSH checkout does the same:

```sh
dsh-server plugin add github:khanecho/dsh-plugin-panels-grid --profile web
```

### Let the agent do it

Ask for the `plugin_manager` tool with `install_bundle` and the spec
`github:khanecho/dsh-plugin-panels-grid`.

### Local development

```sh
git clone git@github.com:khanecho/dsh-plugin-panels-grid.git
cd dsh-plugin-panels-grid
npm install                                    # react + react-dom, for the tests
dsh plugin --profile web add link:$PWD          # live link: edits need no reinstall
```

`link:` keeps the profile pointed at your working copy. Edits to `lib/client.js`
apply on the next page reload; edits to `lib/index.js` need a host restart.

### Update and uninstall

Installed plugins do not update automatically yet (the wizard says the same):
upgrade by uninstalling and installing again, and pin a tag if you want a fixed
version.

```sh
dsh plugin --profile web remove @khanecho/dsh-plugin-panels-grid
```

### Requirements

- DeepSeek Harness **0.2.x** with the **web** profile — the plugin renders in the
  Web UI, and its host half is inert without a `webServer` service.
- No build step and no bundler: the package ships plain ESM JavaScript.
- **No dependencies at all**, deliberately: the host half imports Node builtins
  only. A plugin installed as a directory link resolves its imports from its own
  ancestor directories, where the Harness `node_modules` is absent, so importing
  `@deepseek-ai/schemastery` for a `Config` schema would break that install.

## Screenshots

The workspace and session names in these screenshots are placeholders, and the
account/quota widgets are left out of the frame.

| Edit mode | Settings | Tray over the sidebar | Collapsed sidebar (rail) |
|---|---|---|---|
| <img src="docs/edit-mode.png" alt="Edit mode: draggable tiles with remove badges, dashed empty slots and resize handles" width="240"> | <img src="docs/settings.png" alt="Settings panel: six collapsible groups — Grid, Spacing, Control column, Glow, Tray and Placement — each header carrying its current values, with the grid and placement groups open" width="420"> | <img src="docs/tray.png" alt="The panels tray opened over the sidebar: ten panel buttons in a four-column grid, with a count badge on the tray button and the workspace list still visible below" width="240"> | <img src="docs/rail.png" alt="Collapsed sidebar with the compact grid glyph among the native panel icons" width="240"> |

## Configuration

Defaults for a **fresh** layout come from the plugin's composition entry in the
profile's `cordis.patch.yml`:

```yaml
- id: panels-grid
  name: @khanecho/dsh-plugin-panels-grid
  config:
    cols: 2
    rows: 5
    cell: 34      # row height in px (22..72)
    gap: 4        # gap in px (0..12)
    ctrlGap: 4        # gap between the control-column buttons (0..12)
    ctrlGapLeft: 6    # grid to the control column (0..24)
    ctrlGapRight: 0   # control column to the sidebar wall (0..24)
    insetTop: 5   # space above the grid block in px (0..32)
    insetBottom: 5  # space below the grid block in px (0..32)
    glowPad: 6      # hover glow reach, px on every side (0..16)
    glowStrength: 100  # hover glow brightness in % of the tint's alpha (0..400)
    showLabels: false
    wrapLabels: false       # let a label take several lines while the row height fits
    compact: true           # hide trailing empty rows outside edit mode
    hideNewSession: false   # start a fresh layout with the native New Session button hidden
    pinGrid: true           # keep the grid in place instead of letting the section scroll it away
    trayCols: 4             # tray grid columns (1..6)
    trayRows: 4             # visible tray rows before the grid scrolls (1..12)
    trayCell: 30            # tray row height in px (22..72)
    trayGap: 4              # tray gap in px (0..12)
    alignX: center          # icon + label: left | center | right
    alignY: center          # inside the row: top | center | bottom
    labelFont: 11           # label size in px (8..20)
    glyphSize: 16           # icon size in px (12..28)
    lockSizes: false        # move both by the same amount when one changes
```

The browser half reads them once on mount through `GET /panels-grid/config`; if
the route is unavailable it falls back to the same built-in defaults. Values are
validated when the host half loads: a number is rounded and clamped to its range
and an unusable value falls back to its default, so a typo in the entry can never
keep a profile from booting.

Because the record declares no config schema, the Plugins page shows no
auto-generated form for it — the sidebar **settings** panel is the way to change
the layout, and this entry only carries the defaults for a fresh one.

The user's own arrangement lives in the browser: `localStorage` key
`dsh-panels-grid.v1` (`cols`, `rows`, `cell`, `gap`, `ctrlGap`, `ctrlGapLeft`, `ctrlGapRight`, `insetTop`, `insetBottom`,
`glowPad`, `glowStrength`, `showLabels`, `wrapLabels`, `compact`,
`hideNewSession`, `pinGrid`, `trayCols`, `trayRows`, `trayCell`, `trayGap`, `alignX`,
`alignY`, `labelFont`, `glyphSize`, `lockSizes`, `slots`, `pool`). It is per-browser UI state, not host configuration. The key did not change
with the tray or with the pinned grid, so a layout stored by an earlier version is
picked up as is: the tray fields and `pinGrid` fall back to their defaults (the grid
is pinned) and the old `hideUnplaced`/`unplaced*` keys are simply ignored.

## How it works

The Harness shell owns the panel buttons, so the interesting part is *what a
plugin is allowed to do here*. Verified against DeepSeek Harness 0.2.2-rc.5:

1. **Our own entry, nobody else's touched.** `sidebar.panellist` is a `list` slot:
   a cell is an `id`, and the winner of a cell is the entry with the lower
   `priority`. The plugin adds its own entry (`id: panels-grid`, `order: -1000`)
   and leaves every other entry alone. Overriding another cell would delete its
   icon: `renderSlot(…, { only: id })` renders the winner, and the slot system has
   no way to delegate to a shadowed entry.
2. **Real layout space.** The shell renders one `button.panelRow` per entry and
   puts the entry's glyph inside it. `.panelRow` only has `min-height: 36px` and
   `.panelGlyph` has no fixed size, so a component rendered in *our* row's glyph
   gets real height: the list is `flex: none` and the column is
   `flex-direction: column`. That is the lever that gives vertical space back to
   the workspace region.
   The same row is the horizontal constraint: it carries `padding: 7px 8px` and sits
   inside a `nav` with 12px margins, so a 100%-wide child starts 22px inside the
   sidebar. The grid root therefore takes `margin: 0 -12px` with a compensating
   width — a 10px inset on both sides, and 12px more for the tiles. Nothing clips it:
   the row, the list and the list's parent are all `overflow: visible`; only the
   sidebar column clips, and the inset stays inside it.
3. **Hiding the native rows** is a handful of structural CSS rules anchored on our
   own attribute:

   ```css
   nav:has([data-pg-root="grid"]) > :not(:has([data-pg-root="grid"])){display:none!important}
   nav:has([data-pg-root="grid"]) > :has([data-pg-root="grid"]){display:flex;align-items:stretch;width:100%;min-width:0}
   nav:has([data-pg-root="grid"]) button:has([data-pg-root="grid"]){width:100%;padding-left:0;padding-right:0}
   nav:has([data-pg-root="grid"]) button:has([data-pg-root="grid"]) > span:has([data-pg-root="grid"]){flex:1 1 auto;width:100%;min-width:0}
   ```

   Only the `nav` tag, the “direct child of the list without our marker is hidden,
   the one with the marker is stretched” structure and our own attribute are used —
   no hashed CSS-module class names and no other plugin's identifiers. The rule must
   not assume `button` is that direct child: up to 0.2.1 it was, since 0.2.2 the row
   is `nav > div.panelEntry > button.panelRow` with an *unpin* button beside it. If
   the shell changes that markup again the rule stops matching and the native rows
   reappear next to the grid: a visible degradation, not a
   breakage. The rail uses a different marker (`data-pg-root="rail"`), so the
   rules do not apply there and the rail stays native.

   A fifth rule of the same kind removes the native **New Session** button when
   the *Hide “New Session”* switch is on:

   ```css
   div[data-slot="sidebar"]:has([data-pg-root="grid"][data-pg-hide-new="true"]) > div > button:has(+ nav){display:none!important}
   ```

   That button is not a slot — the sidebar renders it directly beside the panel
   list — so CSS is the only way to take it out. The gate is the same
   own-attribute discipline: the marker is set only in grid mode, so the rail
   keeps its 36px icon and a click there still starts a session.
4. **Foreign glyphs (relay).** An entry gets `renderSlot` only for the children
   *it declares*, and `sidebar.panellist` is already declared by the shell (a
   second declaration throws “already declared”). So a tile takes the winning
   entry of the cell from `ctx.slots.entriesOfSlot` and renders that entry's
   component with the same standard props the renderer handed to us. Entries that
   declare their own `inject` (none of the panel glyphs do) fall back to a
   monogram, and each tile is wrapped in its own error boundary: a crashing
   foreign glyph becomes a monogram instead of taking the whole row down.

5. **The tray is a body portal, and that is deliberate.** The sidebar clips its
   overflow on two levels (`sidebarCol` and the app `frame`), so an absolutely
   positioned panel inside the grid would be cut off exactly where it needs to
   extend. The tray therefore renders through `createPortal` into `document.body`
   with `position: fixed`, at `z-index` below the settings dialog. Its geometry is
   measured from the panel list row (`button` → `nav`), so the panel is as wide as
   the list, sits under its own row, and is re-measured on `resize` and on any
   captured `scroll`. It has **no height**: the element is header plus grid rows, so
   the height follows the content; `trayRows` caps the grid (which then scrolls) and
   the viewport edge caps the panel. The first frame renders hidden until that
   measurement lands, so the panel never flashes in a wrong corner.

   The panel paints `--dsw-alias-bg-layer-1`, not `--dsw-alias-bg-overlay`: the
   overlay token is 95% alpha, and sidebar text bleeding through a floating panel
   reads as a rendering bug.

6. **The pinned grid (the 0.2.2 scroll viewport).** The shell renders the panel
   list and the workspace region as two rows of one viewport
   (`[data-sidebar-scrollport]`, `overflow-y: auto`), and the workspaces section
   sizes itself as `100cqh` of the section's nearest size container — so the rows
   add up to the viewport **plus the navigation** and the viewport scrolls by
   exactly that much. The switch does not fight the wheel; it removes the overflow:

   ```css
   [data-sidebar-scrollport]:has(> nav [data-pg-pin="true"]){grid-template-rows:0 max-content 0 max-content}
   [data-sidebar-scrollport]:has(> nav [data-pg-pin="true"]) > nav{box-sizing:border-box;height:var(--pg-grid-extent,auto)}
   [data-sidebar-scrollport]:has(> nav [data-pg-pin="true"]) > :not(nav){height:calc(100cqh - var(--pg-grid-extent,0px));container-type:size}
   ```

   `--pg-grid-extent` is the band the grid occupies, measured from the block's own
   box (the row's box is not the block's: the block is lifted by `--pg-lift` and the
   row carries a negative bottom margin) and written to the scrollport in a `ref`
   callback, so it lands in the first frame. Zeroing the shell's two spacer rows
   (8px above the list, 2px below) leaves `grid row + region == viewport height`,
   and the region gets the rest of the column.

   The third rule is the part that makes it compose: **the cq origin moves from the
   section to the region**. Every section inside the region — the shell's workspace
   browser and third-party wrappers alike — sizes itself from `100cqh` of its
   nearest container, so a *clamped* region would leave them sized for the full
   viewport and clipped by their own `overflow: hidden` (a real case: a tabs plugin
   composes `calc(100cqh - 42px)` around the workspace browser). Moving the origin
   makes all of them shrink to the space they actually have and scroll their own
   lists. Everything sits behind the plugin's own attribute, which is set only after
   a live measurement — in SSR, in the first frame, in the rail and when the setting
   is off none of the three rules applies, and the sidebar behaves exactly as the
   shell intends.

The plugin styles with theme tokens (`--dsw-alias-*`) and its own `--pg-*`
variables only — no literal colours except the modal scrim and its shadow, so
light and dark themes both work.

## Development and verification

```sh
npm install          # react + react-dom, only for the tests
npm run check        # node --check on both halves
npm test             # 42 tests: host half + client half (real React, SSR render)
npm run verify:browser   # 96 checks in a real browser over CDP
```

The unit suite covers the default-export form the loader reads, the “no Harness
packages imported” invariant for both halves, the composition-entry defaults, the
HTTP route, the slot registration, the structural CSS invariants, glyph relay, the
tile error boundary, compact mode, the rail, persistence, drag & drop (driven
through a stand-in React with persistent `useState` and element capture) and the
tray: the badge and the button appearing only when the tray is not empty, its own
grid variables, the panel's items, the tray-to-slot drag channel, and the four tray
settings written into `localStorage`.

The SSR renderer in this Node build cannot exercise an error boundary, so the
boundary's contract is asserted directly (derived state + fallback).

`npm run verify:browser` is the live check: it opens the Web UI in headless
chromium over CDP and asserts what SSR cannot show — how many native rows are
hidden, how much height the workspace region gained, a real drag & drop, the
settings dialog including both directions of the “New Session” switch, and the whole
tray story: the badge count, the fixed panel staying inside the sidebar's bounds and
under its own row, the panel not covering the whole sidebar, its height growing from
one tray item to ten, the same ten items getting shorter at six columns instead of
four, all four close paths, a real drag & drop from the tray into a slot, equal gaps
between tiles at 2/3/4 columns (also on a deliberately fractional row width), equal
vertical gaps around the grid block in both states (New Session shown and hidden), the
tray's life cycle while a panel is open (opened from the grid and from the tray, a
click inside the panel, and the exit that closes the tray), the two spacing numbers
becoming real gaps (18/22 in the dialog → 18px/22px around the block), the hover glow
box matching the block plus its reach (and the reach/brightness numbers applying), the
pinned grid (the section not overflowing, the grid staying put through a scroll
attempt, the region ending at the section's edge, the cq origin moving, the workspace
list still scrolling, and the switch turning the native scrolling back on), and the
console. It prints 96 checks and writes screenshots. One of them, the workspace
region height, is environment-dependent: in a profile whose sidebar already carries
many panels the region stays small, so a red line there is not a plugin failure.

```sh
DSH_VERIFY_URL="http://127.0.0.1:3080/?token=…" npm run verify:browser
# without DSH_VERIFY_URL the token is read from the last `dsh web` line in
# ~/.local/state/dsh/dsh-web.log
```

CI runs `check` and `test` on Node 22 and 24
([workflow](.github/workflows/ci.yml)).

## Compatibility and limitations

- Tested against DeepSeek Harness **0.2.2-rc.5**. The extension points used are
  the public ones: the `sidebar.panellist` list slot,
  `ctx.slots.entriesOfSlot`/`subscribe`, `ctx.layout.selectPanel`,
  `ctx.layout.panelInfo` (the live `activePanelId` behind the toggle), the client
  `locale` service, and a composition `config` entry.
- Hiding the native rows relies on the shell's `nav` → row-button structure. If
  that changes, the plugin keeps working but the native rows come back next to the
  grid.
- Relay rendering calls a foreign entry's component directly. It is the only way
  to show another plugin's icon without overriding its entry; a foreign glyph that
  needs its own `inject` face shows a monogram instead. The relay has one CSS
  consequence worth knowing: a foreign plugin may hide *its own* row with a rule
  like `button:has([data-its-glyph])`, and since the relayed glyph lives inside our
  row, such a rule reaches the grid too. The grid therefore pins
  `display:flex !important` on its own row, and only the grid's rules decide
  whether that row is painted.
- The grid occupies one row of the panel list, so the space it frees comes from
  columns and compact mode, not from a different position in the sidebar.
- The pinned grid leans on the shell's `[data-sidebar-scrollport]` attribute and on
  the 0.2.2 scroll viewport. Without it (a different shell version, or the
  collapsed rail) the switch simply does not engage and the sidebar scrolls the way
  the shell built it. The same happens when the grid is taller than the sidebar: the
  workspace list keeps at least 96px, otherwise the native scrolling returns.
- The layout is stored in `localStorage`: every browser and every profile keeps
  its own arrangement.
- The tray's geometry depends on the same shell structure the CSS rules do: the
  measurement walks from our root up to the row `button` and its `nav`. If that
  markup changes, the tray falls back to a safe default rectangle in the top-left of
  the viewport instead of disappearing.
- The toggle covers the tiles and tray items. Native rows of the sidebar
  list — the shell's own `PanelRow` — still call `ctx.layout.selectPanel(id)`
  unconditionally, so a repeat click there is a no-op; a plugin cannot change
  that handler, it would need a core patch.

## Like it?

Star the repo, and if you build a plugin whose button deserves a slot in the grid
— it will show up automatically, nothing to wire.

Not on npm yet; installing from git is the supported path for now.

## License

[MIT](LICENSE)

## Полное описание

Живёт рядом с кодом: [docs/manual.md](docs/manual.md).

## Установка

```sh
dsh plugin add github:khanecho/dsh-plugin-panels-grid
```

Или локально, из клона: `dsh plugin add ./dsh-plugin-panels-grid`. Плагин ставится строкой композиции из
`cordis.patch.yml`; после установки нужен рестарт процесса DSH (клиентская половина —
перезагрузка страницы).

## Лицензия

MIT — см. [LICENSE](LICENSE).
