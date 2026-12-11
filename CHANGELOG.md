# Changelog

All notable changes to this plugin are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **The three gaps around the control column are settings of their own.** The edit,
  settings and tray buttons form a column to the right of the grid, and all three
  distances around it are now numbers in a new **Control column** group: `ctrlGap`
  (0..12, default 4) — between the buttons, `ctrlGapLeft` (0..24, default 6) — from
  the grid to the column, which used to be a hard-coded `gap: 6px` on the root — and
  `ctrlGapRight` (0..24, default 0) — from the column to the sidebar wall, a
  `margin-right` on the column itself. The right gap is not air around the block but
  room taken from the grid: `.pg-main` shrinks and `useTrackWidth` recomputes the
  whole-pixel tracks through its `ResizeObserver`, so the grid narrows by exactly the
  sum of both horizontal gaps instead of sliding under the wall or out of the row
  (measured live: 14 left and 12 right take the grid from 226px to 206px, with 9px
  between the buttons). The values reach CSS as `--pg-ctrl-gap`,
  `--pg-ctrl-gap-left` and `--pg-ctrl-gap-right`, are part of the stored layout and of
  the fresh-layout defaults, and are clamped on load, so a layout stored by an earlier
  version gets 4/6/0 — the previous geometry, unchanged.

- **Label text size and icon size are settings of their own, with a link between
  them.** Two numbers in the **Grid** group: `labelFont` (8..20px, default 11) drives
  `--pg-label-font` and feeds the wrapping math — a larger size means fewer lines, so
  the clamp never eats a line that does not fit; `glyphSize` (12..28px, default 16) is
  both the glyph frame and the `size` prop handed to the relayed panel, so icons grow
  with their box instead of overflowing it (an `svg` inside the frame is capped at
  100%). The **Link sizes** switch (`lockSizes`) ties *changes*, not values: +1 to the
  text is +1 to the icon, so a deliberate difference — 6 and 15 in the example — is
  preserved through edits; when one number hits the end of its range the other moves
  by the amount the first actually moved. Both fields are part of the layout and of the
  fresh-layout defaults, and both are clamped on load.

- **Long labels can wrap, as far as the row height allows.** A new switch in the
  **Grid** group — *Wrap labels* (`wrapLabels`, off by default) — turns the single-line
  ellipsis into a multi-line clamp. The number of lines is not guessed: it is computed
  from the same row height the grid uses (11px type at 1.15 leading: one line in a 22px
  row, two in 34px, five in 72px), so enabling it never breaks the compact grid, and the
  remainder still ends with an ellipsis via `-webkit-line-clamp`. The tray gets its own
  `--pg-tray-label-lines` from `trayCell`, because the tray is a portal on `document.body`
  and inherits nothing from the root. With labels off the switch draws nothing, and a
  hidden hint explains the row-height rule once it is on.

- **Alignment of the icon + label pair, on both axes.** Two rows of three segments in
  the **Grid** group: horizontal (left / center / right) and vertical (top / center /
  bottom), both defaulting to center — the old look. The values are `alignX` / `alignY`
  in the layout and reach CSS as `--pg-tile-justify` / `--pg-tile-align`; the tray is a
  portal on `document.body` and inherits nothing from the root, so it gets its own
  `--pg-tray-justify` / `--pg-tray-align` from the same two fields — one setting for
  grid and tray, not two. The host half exposes the same fields as fresh-layout
  defaults and validates them against a closed list, so an unknown value (a layout
  stored by an older version, a typo in the composition entry) falls back to center
  and CSS never receives garbage. Segments are a `role="group"` with `aria-pressed`
  per value, and carry the axis and value in `data-pg-seg` / `data-pg-value` so the
  browser checks do not depend on the interface language.

- **The grid no longer scrolls out of sight.** Since the 0.2.2 sidebar the panel
  list and the workspace region are two rows of *one* scroll viewport, and the
  workspace section sizes itself as `100cqh` of the section's container — so the
  rows added up to the viewport height *plus the navigation*, and a filled grid
  overflowed the section and scrolled itself away just to show the workspace list
  in full. A new switch — *Keep the grid in place*, the fourth one in the **Grid**
  group, on by default (`pinGrid`, also a fresh-layout default in the composition
  entry) — removes the reason to scroll rather than switching scrolling off: the
  shell's two spacer rows are zeroed, the grid's row takes exactly the band the
  block occupies (`--pg-grid-extent`, measured from the block's own box and written
  in a `ref` callback so it lands in the first frame), and the workspace region
  takes the rest of the column as `calc(100cqh - band)` with `container-type: size`
  on itself. That last part is what makes it compose: **the cq origin moves from
  the section to the region**, so nested sections — the shell's workspace browser
  and third-party wrappers that compose their own `100cqh` math (a real case: a tabs
  plugin subtracting its 42px strip) — shrink to the space they actually have and
  keep scrolling their own lists instead of being sized for the full viewport and
  clipped by their own `overflow: hidden`. Live: the section's overflow goes
  111px → 0, the band is 111px, the region 312.6px ending exactly at the section's
  bottom, the inner list still scrolls (230/1136) and the top of the grid does not
  move by a single pixel.
- The setting is **safe by construction**: the three rules hang on the shell's
  public `[data-sidebar-scrollport]` attribute plus the plugin's own `data-pg-pin`,
  which is only set after a live measurement — in SSR, in the first frame, in the
  collapsed rail and with the switch off nothing matches, and the shell's own
  scrolling stays in charge. If the grid is taller than the sidebar (less than 96px
  left for the workspace list) the mode does not engage at all and the native
  scrolling returns. A layout stored before this version has no `pinGrid` field and
  is read as pinned; the `localStorage` key did not change.
- `verify:browser` gained the pinned-grid story: the section not overflowing, the
  grid staying put through a real scroll attempt, the region ending at the
  section's edge, the cq origin moving, the workspace list still scrolling, and the
  switch turning the native scrolling back on (96 checks now).

### Fixed

- **Scrolling the section could shove the grid down and leave a gap above it.** With
  *Keep the grid in place* off, the panel list lives in the shell's scroll section. The
  block's lift was measured from viewport rects, but only one of the two boxes scrolls:
  the block rides with the content while the neighbour it measures against — the New
  Session row above the scroll area — stays put. A re-measure taken while the section
  was scrolled (a window resize, a settings change) therefore read the scroll offset as
  «the neighbour ends far below the block» and produced a lift of `-scrollTop`: at 187px
  of scroll `--pg-lift` became `-182px`, `margin-top` 175px, and the grid dropped into
  the middle of the column with empty space above it until the next re-measure at rest —
  which is exactly why it looked intermittent. The lift is now computed in the section's
  content coordinates: a neighbour inside the scroller keeps its rect as is, one outside
  gets the `scrollTop` added back, and the clip-edge headroom uses the same frame. A
  floor of `-(insetTop + 24)` keeps any future measurement error from turning into
  hundreds of pixels of air. Live: scroll to the bottom + `resize` → `--pg-lift` stays
  5px and `margin-top` -12px; `verify:browser` pins that comparison (110 checks).

- **The hover accent was painted twice, so it read as crooked.** Since the 0.2.2 sidebar
  markup the core draws the row's hover/active accent on the wrapping `div`, not on the row
  button — and that wrapper is not the block's rectangle (the block is lifted 12px by
  `--pg-lift`, the wrapper is not: 264×101 against 259×110, different corner radius). The
  plugin only neutralised the *button's* background, so two accent rectangles appeared at
  once: the core's box and the plugin's `::before`, offset against each other, and the
  semi-transparent wrapper also lit up the 4px gaps between tiles (a glowing mesh plus a
  stray accent column right of the grid). The structural rule that stretches our row now
  also sets `background: transparent !important` on the wrapper, leaving the plugin's glow
  as the only accent. `verify:browser` gained a case that injects the core's accent onto the
  wrapper and asserts our rule wins (87 checks).

- **A glyph that fills its parent no longer eats the label.** With two columns and *Show
  labels* on, some tiles read «T…», «Syste…», «Open…» and «MCP» was clipped, with a wide
  empty band between the icon and the text. The cause is not the label styles: the relayed
  glyph was a direct flex child of the tile, and four installed panels
  (`tm-glyph`, `spm-glyph`, `mm-glyph`, `oz-glyph`) size themselves with
  `width:100%;height:100%` — correct in the core, where their glyph sits in a
  content-sized `span` and `100%` resolves to `auto`. In the tile the same percentage is
  resolved against a flex container with a *definite* width, so the glyph took 55–77px of
  the 111px tile, the label was the only shrinkable sibling left and the deficit (179px of
  content in 103px) was split by base size — leaving 19–41px for the text. Every glyph now
  renders inside `GlyphFrame`: a `flex:none` box of the slot's `size` (18px by default, 16px
  in the tray), so `100%` means «as big as the icon» again. Measured live at 2×5 in a 226px
  grid: glyph boxes 16px, labels 24–80px («System prompt», «OpenCode Zen», «MCP» all whole).
  The only remainder is «Automation tasks» — 84px of text against 82px available, an honest
  limit of two columns at 226px, not a layout bug. `test/client.test.js` pins the frame and
  its `flex:none`, `verify:browser` pins the box being icon-sized in a real tile.

## [0.3.1] - 2026-11-23

### Added

- **Configurable spacing above and below the grid block.** The settings panel grew a
  **Spacing** section with two numbers, *Above the grid (px)* and *Below the grid
  (px)* — both 0..32, default 5/5, plus the two hover-glow numbers below them,
  persisted like every other layout field and settable as fresh defaults
  (`insetTop`, `insetBottom`, `glowPad`, `glowStrength`) in the composition entry.
  The upper one is measured against the nearest visible edge above the block (the
  header's content, or the New Session button), the lower one becomes the real gap to
  the Tasks row, so equal numbers keep the block centred. Verified live: 18/22 in the
  settings produce exactly 18px and 22px around the block.

- **Panels tray.** Everything that does not fit the grid now goes to a tray instead
  of a row of chips under it: a panel taken out with the tile's `×`, a panel set to
  *Not placed* in the placement list, and a panel that simply has no free slot.
- A **separate tray button** — the third one in the control column, after *edit* and
  *settings* — with an inbox glyph and a count badge. It only exists while the tray
  has something in it.
- The tray opens as a **panel over the main sidebar**: a `position: fixed` portal
  into `document.body` (the sidebar clips its overflow on two levels, so an
  in-place absolutely positioned panel would be cut off), as wide as the panel list
  and anchored right under its own row, never past the window edge.
- The panel **has no set height**: it is header + grid rows, so it grows and shrinks
  with its content and only stops at the window edge — the rest of the sidebar stays
  visible around it. `trayRows` caps the visible rows; beyond that the grid scrolls
  inside the panel.
- The tray has **its own grid**: `trayCols` (1..6, default 4), `trayRows` (max visible
  rows, 1..12, default 4), `trayCell` (row height, 22..72, default 30) and `trayGap`
  (0..12, default 4), all editable in the settings panel and usable as fresh-layout
  defaults in the composition entry.
- Closes on a second click of its button, on a click outside the panel, on `Escape`
  (when the settings panel is open, `Escape` belongs to it), and after choosing a
  panel — the panel opens in the main column and the tray gets out of the way.
- In edit mode tray items are draggable into grid slots, the same channel the chips
  used before.

### Changed

- **The settings panel is organised into five collapsible groups.** Twelve numbers
  and three switches in one flat list had turned the dialog into a scroll hunt. It
  now has **Grid** (columns, rows, row height, gap, the three switches), **Spacing**
  (the two insets), **Glow** (presets over the two numbers), **Tray** (its four
  numbers) and **Placement** (per-panel slot assignment). Grid and Placement open by
  default, the rest start closed; every header carries the current values —
  `2×5 · 34px`, `5 / 5 px`, `6px · 100%`, `1 in tray · 4×4`, `10 / 10 slots` — so a
  closed group still tells you where it stands. Which groups are open lives in its
  own `localStorage` key (`dsh-panels-grid.ui.v1`) and survives both page reloads and
  *Reset layout*: UI state never mixes into the layout the host serves. Group headers
  are real buttons (`aria-expanded`, `aria-controls`, Enter/Space) on sections named
  by their own title, and the chevron sits in the dialog's padding gutter so titles
  line up with the controls below them.

- **Glow presets.** The **Glow** group opens with four chips — *Off* (0px/0%),
  *Soft* (4px/60%), *Standard* (6px/100% — the default) and *Strong* (10px/250%) —
  that set the reach and brightness pair in one click. The highlighted chip is
  derived from the two numbers, so a preset can never disagree with them; the raw
  fields stay underneath for fine tuning.

- **Match top.** When the two insets differ, **Spacing** offers a *Match top* chip
  that copies the upper value into the lower one — symmetric rhythm in one click.

- **The tray now lives as long as the panel it opened.** Choosing a panel from the
  tray used to dismiss the tray at once, which made switching between panels a
  two-click dance. Now the panel opens in the main column and the tray stays open
  over the sidebar; while a plugin panel is active, a click inside that panel does
  not dismiss the tray either. The tray closes when you **leave the panel** — the
  tile or tray item toggle that returns to the conversation, another panel being
  closed, or leaving to a session (`activePanelId` goes from an id to `null`);
  explicitly it still closes on its own button, the `×`, and `Escape`. A build
  without `ctx.layout.panelInfo`/`usePanelInfo` keeps the old “select and close”
  behaviour via the missing transition source: the tray then stays until dismissed.
  The live check walks both paths (panel opened from the grid and from the tray,
  outside click inside the panel, and the exit that closes the tray).

- **Symmetric vertical rhythm around the grid.** Above the row the shell puts a 4px
  header margin and, when it is not hidden, the 38px New Session button with a 12px
  margin; below it puts an 8px margin and the Tasks pill with its own 5px inset; the
  row itself adds `padding: 7px 0`. The grid therefore sat 11px under the block above
  and 20px above the Tasks row (12/20 with New Session shown). The grid root now eats
  the row's vertical padding (`margin: -7px -12px`) and two structural rules remove
  the neighbours' extra margins in grid mode —
  `nav:has(> button [data-pg-root="grid"]){margin-bottom:0}` and the New Session
  button's `margin-bottom: 12px → 4px`. With New Session shown that leaves **4px
  above and 5px below** (the 5px is the pill's own inset). With it hidden the block
  above is the shell's header, which carries 16–17px of **empty padding below its
  content** — so the grid measures that dead space at mount (a ref callback writes
  `--pg-lift`, before the first paint, so nothing jumps) and pulls itself up by it,
  which keeps the visible air at **5px above and 5px below**. `npm run
  verify:browser` asserts the two gaps are within 2px of each other in both states.

- **Wider grid, larger utility buttons.** The shell's panel row carries `padding:
  7px 8px` and sits inside a `nav` with 12px margins, so the grid block started 22px
  inside the sidebar on both sides. The grid root now pulls the 12px back
  (`margin: 0 -12px; width: calc(100% + 24px)`), leaving a symmetric 10px inset and
  ~12px more width for the tiles (103px → 112px per tile at two columns). Nothing
  clips it: the row, the list and its parent are all `overflow: visible`. The three
  utility buttons (edit, settings, tray) grow from 20×20 to 26×26 with 16px glyphs;
  the close buttons in the portalled panel headers stay 20px. The tray measures its
  horizontal geometry from the grid row now, so the panel lines up with the widened
  grid instead of the narrower native list.

- **Renamed to the workspace convention.** Package name `dsh-panels-grid` →
  `@khanecho/dsh-plugin-panels-grid`, repository `khanecho/dsh-panels-grid` →
  `khanecho/dsh-plugin-panels-grid` (2026-11-07). The package was the last
  unscoped `dsh-plugin-*` hold-out: every other plugin of the workspace is
  `@khanecho/dsh-plugin-<id>`, and the prefix is how the plugin is found in
  npm/GitHub search. Install specs change to
  `dsh plugin add github:khanecho/dsh-plugin-panels-grid`.
- **What deliberately did NOT change** — behaviour surface: the `localStorage`
  key `dsh-panels-grid.v1` (renaming it would drop an existing layout), the
  panel id `panels-grid` in the composition, the `GET /panels-grid/config`
  route, and the `panelsGrid` namespace. The browser loader id and the
  `cordis.patch.yml` `name:` did change — they must equal the package name or
  the plugin silently fails to load.
- **GitHub side finished the same day**: the repository `khanecho/dsh-panels-grid`
  was renamed to `khanecho/dsh-plugin-panels-grid`, `origin` moved to the new
  SSH URL, and the rename commit was pushed. The old URL keeps resolving through
  GitHub's redirect, but nothing here depends on it. Two facts worth knowing
  before pointing a `github:` spec at it: the repository is **private**, so the
  spec needs a machine that already has access; and it carries **no tags** — the
  publish reset dropped the old ones, so tag pinning has nothing to pin yet.

- Clicking the tile of the panel that is already open now **returns to the
  conversation** instead of doing nothing. The grid reads the live
  `activePanelId` from `ctx.layout.panelInfo` and passes `null` to
  `ctx.layout.selectPanel` on a repeat click, so the second click is a toggle
  (panel ⟷ conversation) rather than a no-op. Chips of unplaced panels and the
  keyboard path (Enter/Space on a tile) go through the same bridge. A build
  without `ctx.layout.panelInfo` keeps the old behaviour: plain selection.

### Removed

- The **chips row** under the grid and the settings category **Unplaced panels**
  (`hideUnplaced`, `unplacedWidth`, `unplacedHeight`, `unplacedIcon`). The tray
  replaces both: hidden is now the default state of an unplaced panel (it waits in a
  closed tray), and the chip box is replaced by the tray grid.
- The `localStorage` key did not change (`dsh-panels-grid.v1`), so an existing layout
  keeps working: a stored `cols`/`rows`/`slots`/`pool` is applied as before, the new
  tray fields fall back to their defaults, and the old `unplaced*` keys are ignored.

### Fixed

- **Sidebar rows were duplicated and the grid stuck at 183px after the 0.2.2 core
  upgrade.** Harness 0.2.2 wrapped every panel row in a `div` and put an *unpin*
  button beside it (`nav > div.panelEntry > button.panelRow` + `button.panelUnpin`),
  so the structural rules that assumed `nav > button` silently stopped matching: every
  native row stayed visible next to the grid, and the grid itself only got the glyph's
  content width. The rules are now written from **our own marker**, not from the tag:
  a direct child of `nav` that does **not** contain `[data-pg-root="grid"]` is hidden,
  the one that does contain it is stretched to `width:100%`, the row button loses its
  horizontal padding (38px on the right belonged to the unpin button) and the unpin
  button inside our row is hidden too. Measured live on a 264px list: the row goes from
  183px to **259px**, the grid from 151px to **227px** (tracks 27px → **42px**).
- The grid glyph span is now `flex:1 1 auto; width:100%; min-width:0`, and the grid root
  is `width:100%` without the old `margin:0 -12px` / `width:calc(100% + 24px)`
  compensation — 0.2.2 hands the full width to the row itself.
- **The measurement code follows the new markup.** The spacing lift and the tray anchor
  look the panel list up as `nav` (was `row.parentElement`, which 0.2.2 turns into the
  row wrapper), the neighbour above the list is found by walking ancestors inside the
  `data-slot="sidebar"` slot, and the lift is capped at the top of the list's own scroll
  container: since 0.2.2 the list lives in an `overflow-y:auto` section, and a block
  lifted above that edge would be clipped. The upper spacing is measured from the
  neighbour's **box** (the old "eat the header's empty padding" trick cannot work inside
  a scrollport), and a **negative** lift lets *Above the grid* push the block down when
  the wanted gap is larger than the natural one — so both spacing numbers keep working.
- **The New Session toggle works again.** 0.2.2 keeps that row as `div > div > button`
  in front of the section that holds `nav`, so the old `div > button:has(+ nav)` rule
  never matched. Both layouts are covered by the rule now.
- `npm run verify:browser` reads the same structure (list as `nav`, the New Session row,
  box-based spacing) and tolerates 1px rounding of the new geometry.
- **The settings dialog is opaque again.** Its background was the 95%-transparent
  `bg-overlay` token, so the conversation behind it showed through the panel and read
  as a rendering bug. It is now painted as `bg-overlay` over the opaque
  `bg-layer-1` — the same pairing (and for the same reason) the tray panel uses.

- **The hover glow has a reach and a brightness setting.** `glowPad` (0..16, default
  6) makes the glow extend that many pixels past the block on **all four sides** —
  `inset: calc(-1 * var(--pg-glow-pad))` on the root's `::before` — and
  `glowStrength` (0..400, default 100) sets its brightness as the **fill's alpha**:
  the host token is a 15%-alpha tint, and `rgb(from <token> r g b / calc(alpha ×
  strength))` scales that alpha instead of stacking opacity, so 400% is four times
  denser than the theme's own hover tint — the much brighter ceiling the previous
  100%-opacity cap could not reach. A plain `background: var(--token)` stays as the
  fallback for browsers without relative colour syntax. Both live in the **Spacing** section of the settings
  panel, persist like the rest of the layout and work as fresh-layout defaults in the
  composition entry. The live check asserts the glow box is `block + 2 × reach` and
  that changing the numbers to 4px/50% moves it exactly by 4px with opacity 0.5.

- **The hover glow follows the grid block now.** The shell paints the row's
  `:hover` (and `panelActive`) background on the row button's box — and that box is
  no longer the block: the grid pulls 4px out of it on both sides and is lifted
  above it by `--pg-lift`, so the glow sat inset, clipped against the tiles and
  hanging low. The row's own background is suppressed in grid mode and the glow is
  painted as a `::before` of the grid root (`inset: 0`, the shell's
  `--dsw-radius-md` and `--dsw-alias-interactive-bg-hover`), so it covers the whole
  block — left, right and up — and the live check asserts the glow box equals the
  block box while staying larger than the old row box.

- **Even gaps between tiles.** `repeat(N, minmax(0,1fr))` turns into fractional
  tracks as soon as the grid width is not a multiple of the columns (a sidebar
  resized to 297.4px gives 54.25px tracks), and Chromium then snaps every tile's
  border box to the device pixel grid on its own: the painted gaps alternate
  4px / 5px, which at dpr 1 reads as “the gap between the middle columns is
  bigger”. Both grids (the panel grid and the tray grid) now measure themselves
  through a `ResizeObserver` and set **integer track widths** (`repeat(N, 54px)`),
  so all tiles share one fractional base and round identically at any dpr. The
  leftover 0..N−1 px stays inside the grid element on the right, so the sidebar's
  10px outer insets do not move and the utility buttons keep their right edge.
  `npm run verify:browser` now asserts equal gaps at 2, 3 and 4 columns, and
  repeats it with the row deliberately 0.4px too wide — the case that produced
  fractional tracks before.

- The grid row no longer disappears when a foreign panel plugin hides its own
  row. `hidden-agent` hides its sidebar row with
  `html[data-ha-companions="0"] button:has([data-hidden-agent-glyph])` while it
  has no hidden chats; because the grid relays that glyph inside its own tile,
  the `:has()` matched our ancestor row and the whole grid vanished. The grid
  row now pins `display:flex !important` on itself, so only its own rules decide
  whether it is painted. Found with `npm run verify:browser`, which went from
  30/37 to 37/37.

- Header buttons **edit** and **settings** no longer render blank. Their
  13px glyphs were being squeezed to zero width by a foreign plugin that reuses
  the `pg-` class prefix (`dsh-panels-grid` → `pg`) and declares its own
  `.pg-btn` with `padding: 0 12px`: 24px of padding inside a 20px border-box
  leaves no room for the icon. The collision is fixed at the source — the
  podgroups plugin renamed its styles to `pod-` — and `npm run verify:browser`
  now asserts that both header buttons stay 20×20 with `padding: 0px` and a
  glyph of at least 12px, so a future prefix clash fails the run (39 checks).

### Notes

- Verified live against DeepSeek Harness 0.2.2-rc.5: **38 unit tests** and **86 live
  checks** in headless chromium over CDP. Since the sidebar markup fix the live run reads
  the 0.2.2 structure (the panel list as `nav`, the New Session row as a `div`, spacing
  from the neighbour's box) and takes the panel count from the plugin's own tiles plus
  the tray badge, so a profile with a different number of panels no longer fails the tray
  checks. The tray checks cover the button badge, the
  fixed panel staying inside the sidebar bounds and under its own row, the panel not
  covering the whole sidebar, the height growing from one tray item to ten, the same
  ten items getting shorter at six columns instead of four, all four close paths,
  dragging from the tray in edit mode, and `Escape` ordering against the settings
  panel. The reported case is reproduced live: squeeze the grid to a single slot and
  watch every other panel end up in the tray. Since the gap fix, the run also
  measures tile gaps at 2, 3 and 4 columns and repeats it on a deliberately
  fractional row width, so a fractional-track regression fails the live check.
- The panel is opaque on purpose: `--dsw-alias-bg-overlay` is 95% alpha, and sidebar
  text bleeding through a floating panel reads as a bug, so the tray paints
  `--dsw-alias-bg-layer-1` instead.

## [0.3.0] - 2026-10-21

### Added

- Settings category **Unplaced panels**. A panel taken out of the grid — the tile's
  `×`, or the *Not placed* choice in the placement list — kept showing up as a chip
  under the grid, and there was no way to turn that off. The category now holds one
  switch, **Hide unplaced panels** (the chips row disappears outside edit mode; edit
  mode keeps it, because that is where a chip is dragged back), and three numbers for
  the chip box: **width** (16..120), **height** (16..72) and **icon size** (8..48),
  defaulting to 26 × 22px with a 14px icon.
- The same four fields work as fresh-layout defaults (`hideUnplaced`,
  `unplacedWidth`, `unplacedHeight`, `unplacedIcon`) in the composition entry, clamped
  by the host half and mirrored by the browser half.

### Changed

- Chips are sized by our own `--pg-up-w`/`--pg-up-h` variables instead of a fixed
  `height: 22px`, so their box is a setting rather than a CSS constant.

### Notes

- Verified live against DeepSeek Harness 0.2.1-rc.2: 27 unit tests and 37 live
  checks in headless chromium over CDP. The live run reproduces the reported case
  (unplace a panel, watch the chip) and asserts the switch in both directions.

## [0.2.0] - 2026-10-20

### Added

- Setting **Hide “New Session”**: one switch in the grid settings removes the
  native New Session button from the expanded sidebar (38px plus its 12px margin)
  and hands that row to the workspace list. It behaves like the other layout
  settings — persisted in `localStorage`, cleared by *Reset layout*, and usable as
  a fresh-layout default (`hideNewSession: true` in the composition entry).
- The removal is structural CSS only: the public `div[data-slot="sidebar"]` anchor,
  the “button before the panel list” shape and our own `data-pg-hide-new` marker,
  which is set only in grid mode. The collapsed rail keeps its icon on purpose —
  there the click is the only way to start a session.
- Live check toggles the switch and asserts both directions (27 checks).

### Fixed

- The live check's “full canvas in edit mode” assertion no longer depends on how
  many panels are installed: it compares the number of rendered slots with the
  layout's `cols × rows` instead of “more empty slots than in idle”, which was
  false on a nearly full grid.

### Notes

- Verified live against DeepSeek Harness 0.2.1-rc.2: 24 unit tests and 27 live
  checks in headless chromium over CDP.

## [0.1.0] - 2026-10-11

First public release.

### Added

- Sidebar panel grid: the global panel buttons of `sidebar.panellist` are
  collected into a resizable X×Y grid (2 columns × 5 rows by default) with the
  full X×Y canvas visible in edit mode.
- Edit mode with HTML5 drag & drop between slots, a per-tile `×` that takes a
  panel out of the grid, and resize handles (right edge = columns, bottom edge =
  rows).
- Settings panel: columns, rows, row height, gap, labels under the icons, compact
  mode, per-panel slot assignment and a layout reset.
- Compact mode (default on): trailing empty rows are not drawn outside edit mode,
  so five panels take 110px instead of the native list's 200px.
- Chips for panels that do not fit the grid, so nothing becomes unreachable.
- Rail mode: one compact glyph in the collapsed sidebar that expands it.
- Host half: `GET /panels-grid/config` serves fresh-layout defaults from the
  composition entry, validated and clamped at load time.
- Layout persistence in `localStorage` (`dsh-panels-grid.v1`).

### Notes

- The host half imports Node builtins only, so a `link:` install from a clean
  clone works without the Harness `node_modules` beside the package. The record
  therefore declares no config schema; the sidebar settings panel is the UI.
- Verified against DeepSeek Harness 0.2.0-rc.2: 23 unit tests and 24 live checks
  in headless chromium over CDP.

[Unreleased]: https://github.com/khanecho/dsh-plugin-panels-grid/compare/v0.3.1...HEAD
[0.3.1]: https://github.com/khanecho/dsh-plugin-panels-grid/releases/tag/v0.3.1
[0.3.0]: https://github.com/khanecho/dsh-plugin-panels-grid/releases/tag/v0.3.0
[0.2.0]: https://github.com/khanecho/dsh-plugin-panels-grid/releases/tag/v0.2.0
[0.1.0]: https://github.com/khanecho/dsh-plugin-panels-grid/releases/tag/v0.1.0
