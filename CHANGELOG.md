# Changelog

All notable changes to this plugin are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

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

### Fixed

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

[Unreleased]: https://github.com/khanecho/dsh-plugin-panels-grid/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/khanecho/dsh-plugin-panels-grid/releases/tag/v0.3.0
[0.2.0]: https://github.com/khanecho/dsh-plugin-panels-grid/releases/tag/v0.2.0
[0.1.0]: https://github.com/khanecho/dsh-plugin-panels-grid/releases/tag/v0.1.0
