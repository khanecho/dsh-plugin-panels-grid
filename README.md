# @khanecho/dsh-plugin-panels-grid

**Turns the stack of panel buttons in the DeepSeek Harness sidebar into a grid, so the workspace list keeps its height.** DeepSeek Harness gives every global panel a full-width row of at least 36px, and with a handful of panels installed the list of workspaces and sessions is squeezed into whatever is left. This plugin arranges those buttons into a configurable X×Y grid, with an edit mode for dragging tiles and resizing by an edge, and a settings panel for spacing, alignment, labels, glow and the tray. Panels that do not fit wait in a tray instead of pushing everything else down.

## What you get

- **A grid of X×Y slots** (2×5 by default). Each panel keeps its own icon, its own click behaviour and its active highlight.
- **Edit mode** — the pencil button: drag tiles between slots, drop onto an empty one, remove a panel with the small ×, and drag the right edge for columns or the bottom edge for rows.
- **A settings panel** in six collapsible groups — Grid, Spacing, Control column, Glow, Tray and Placement — each header showing the current values, with a layout reset in the footer.
- **A tray** for panels that do not fit: an inbox button with a count badge opens them over the sidebar, and they can be dragged from the tray into a slot.
- **Click to come back.** The tile of the panel that is already open is a toggle: a second click returns the main column to the conversation (also for tray items and Enter/Space).
- **Labels under the glyphs, on request**, wrapped to the row height, with separate text and icon sizes and an optional lock that moves both by the same amount.
- **Keep the grid in place.** One switch stops the kernel from scrolling the panel list away, and the workspace list takes the rest of the column and scrolls on its own.
- **The native "New Session" row can be hidden** from the expanded sidebar; the rail keeps its icon and the shortcut still works.

## Install

```sh
dsh plugin --profile web add @khanecho/dsh-plugin-panels-grid
# from source
git clone https://github.com/khanecho/dsh-plugin-panels-grid.git
cd dsh-plugin-panels-grid && dsh plugin --profile web add link:.
```

Restart the DSH process (host half) and reload the page (client half).

## Configuration

The record lives in `cordis.patch.yml` and declares no `Config` schema on purpose: a `link:` install from a clean clone then needs no harness package at import time. The composition entry is edited by hand, and every field also has a control in the settings panel.

| Field | Default | What it does |
|---|---|---|
| `cols` / `rows` | `2` / `5` | grid size |
| `cell` | `34` | row height, px (22..72) |
| `gap` | `4` | gap between tiles, px |
| `showLabels` / `wrapLabels` | `false` / `false` | draw labels under the glyphs, and wrap them to the row height |
| `labelFont` / `glyphSize` | `11` / `16` | text size and icon size, px; `lockSizes` moves both by the same amount |
| `alignX` / `alignY` | `center` / `center` | where the glyph and label sit inside a tile |
| `compact` | `true` | trims trailing empty rows outside edit mode |
| `hideNewSession` | `false` | hides the native New Session row in the expanded sidebar |
| `pinGrid` | `true` | keeps the grid in place and gives the workspace list the rest of the column |
| `insetTop` / `insetBottom` | `5` / `5` | space above and below the block, px |
| `ctrlGap` / `ctrlGapLeft` / `ctrlGapRight` | `4` / `6` / `0` | gaps of the edit/settings/tray column, px |
| `glowPad` / `glowStrength` | `6` / `100` | hover glow reach (px) and brightness (%, up to 400) |
| `trayCols` / `trayRows` / `trayCell` / `trayGap` | `4` / `4` / `30` / `4` | the tray's own grid |

## How it works

- `lib/index.js` — host half: reads the composition entry, clamps numbers and flags into their ranges, and serves `GET /panels-grid/config`, which the browser half reads for a fresh layout. It imports `node:*` only.
- `lib/route-guard.js` — the guard wrapped around that route.
- `lib/client.js` — browser half: the `sidebar.panellist` record (`id: panels-grid`, `order: -1000`), the grid, edit mode, the tray and the settings panel, with layout and UI state in two separate `localStorage` keys.

## Tests

```sh
npm test
npm run check
npm run verify:browser
```

47 tests cover the host and browser halves against real React/SSR. `verify:browser` drives a live DSH page in headless Chromium over CDP and runs 119 checks — point it at the GUI with `DSH_VERIFY_URL` or it reads the last `dsh web` line from the log.

## Documentation

[`docs/manual.md`](docs/manual.md) — full manual. [`CHANGELOG.md`](CHANGELOG.md) — version history.

## License

MIT — see [LICENSE](LICENSE).
