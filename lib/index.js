/**
 * @khanecho/dsh-plugin-panels-grid — host half: defaults for a fresh layout, and the HTTP route
 * the browser half reads them from.
 *
 *   GET /panels-grid/config → { ok: true, config: { cols, rows, cell, gap, ctrlGap,
 *                             ctrlGapLeft, ctrlGapRight, insetTop, insetBottom,
 *                             glowPad, glowStrength, showLabels,
 *                             compact, hideNewSession, pinGrid, trayCols,
 *                             trayRows, trayCell, trayGap, alignX, alignY,
 *                             wrapLabels } }
 *
 * The route is registered only where a `webServer` service exists (a web
 * profile), through `ctx.inject(['webServer'], …)` rather than
 * `ctx.get('webServer')`: when `apply` runs, a sibling bundle's fiber may not be
 * active yet, so `ctx.get` would return undefined and the route would never be
 * registered at all.
 *
 * IMPORTS NODE BUILTINS ONLY — deliberately. A plugin installed as a directory
 * link (`dsh plugin add link:/path/to/dsh-plugin-panels-grid`) resolves its imports from
 * its own ancestor directories, where the harness `node_modules` is absent, so
 * importing `@deepseek-ai/schemastery` for a `Config` schema would break that
 * install. The composition entry is validated in `readDefaults` instead.
 *
 * Consequence worth knowing: the record declares no schema, so the Plugins page
 * shows no auto-generated form for it (the record reports no config schema). The
 * plugin has its own settings panel in the sidebar, and the composition entry
 * stays editable by hand in `cordis.patch.yml` — see README.
 */

import { guardedServer } from './route-guard.js'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'panels-grid'

/** No hard dependencies: `webServer` comes through `ctx.inject`. */
export const inject = []

/** Route owned by this plugin. */
export const ROUTE_CONFIG = '/panels-grid/config'

/** Accepted ranges, mirrored by the clamp in the browser half (lib/client.js). */
export const LIMITS = {
  cols: [1, 8],
  rows: [1, 12],
  cell: [22, 72],
  gap: [0, 12],
  ctrlGap: [0, 12],
  ctrlGapLeft: [0, 24],
  ctrlGapRight: [0, 24],
  insetTop: [0, 32],
  insetBottom: [0, 32],
  glowPad: [0, 16],
  glowStrength: [0, 400],
  trayCols: [1, 6],
  trayRows: [1, 12],
  trayCell: [22, 72],
  trayGap: [0, 12],
  labelFont: [8, 20],
  glyphSize: [12, 28],
}

/** Accepted tile alignments: `alignX` moves the icon+label pair, `alignY` the row. */
export const ALIGN_X = ['left', 'center', 'right']
export const ALIGN_Y = ['top', 'center', 'bottom']

/** Defaults for a fresh layout: a 2×5 grid and a 4-column tray. */
export const DEFAULTS = {
  cols: 2,
  rows: 5,
  cell: 34,
  gap: 4,
  ctrlGap: 4,
  ctrlGapLeft: 6,
  ctrlGapRight: 0,
  insetTop: 5,
  insetBottom: 5,
  glowPad: 6,
  glowStrength: 100,
  showLabels: false,
  wrapLabels: false,
  compact: true,
  hideNewSession: false,
  pinGrid: true,
  trayCols: 4,
  trayRows: 4,
  trayCell: 30,
  trayGap: 4,
  alignX: 'center',
  alignY: 'center',
  labelFont: 11,
  glyphSize: 16,
  lockSizes: false,
}

/**
 * Read one numeric field of the composition entry, clamped to its range.
 * Accepts a plain value or a volatile wrapper (`{ get() }`) so a future schema
 * change does not silently turn a setting into its default.
 * @param config - raw composition entry.
 * @param key - field name; also a key of {@link LIMITS}.
 * @returns a whole number inside the documented range.
 */
function readNumber(config, key) {
  const field = config === null || typeof config !== 'object' ? undefined : config[key]
  const value = field !== null && typeof field === 'object' && typeof field.get === 'function'
    ? field.get()
    : field
  const [low, high] = LIMITS[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULTS[key]
  return Math.min(high, Math.max(low, Math.round(value)))
}

/**
 * Read one boolean field of the composition entry.
 * @param config - raw composition entry.
 * @param key - field name; also a key of {@link DEFAULTS}.
 * @returns the flag, or its default.
 */
function readFlag(config, key) {
  const field = config === null || typeof config !== 'object' ? undefined : config[key]
  const value = field !== null && typeof field === 'object' && typeof field.get === 'function'
    ? field.get()
    : field
  return typeof value === 'boolean' ? value : DEFAULTS[key]
}

/**
 * Read one closed-list field of the composition entry (`alignX` / `alignY`).
 * Accepts the same volatile wrapper as {@link readFlag}; anything outside the
 * list falls back to its default.
 * @param config - raw composition entry.
 * @param key - field name.
 * @param allowed - accepted values.
 * @returns a value from `allowed`.
 */
function readChoice(config, key, allowed) {
  const field = config === null || typeof config !== 'object' ? undefined : config[key]
  const value = field !== null && typeof field === 'object' && typeof field.get === 'function'
    ? field.get()
    : field
  return allowed.includes(value) ? value : DEFAULTS[key]
}

/**
 * Resolve the composition entry into the defaults sent to the browser.
 * Tolerant by design: a UI default must never keep a profile from booting, so an
 * unusable value falls back to its default and a number is clamped to its range.
 * @param config - raw composition entry from `cordis.patch.yml`.
 * @returns `{ cols, rows, cell, gap, ctrlGap, ctrlGapLeft, ctrlGapRight, insetTop,
 *   insetBottom, glowPad, glowStrength, showLabels, wrapLabels, compact,
 *   hideNewSession, pinGrid, trayCols, trayRows, trayCell, trayGap, alignX, alignY }`.
 */
export function readDefaults(config) {
  return {
    cols: readNumber(config, 'cols'),
    rows: readNumber(config, 'rows'),
    cell: readNumber(config, 'cell'),
    gap: readNumber(config, 'gap'),
    ctrlGap: readNumber(config, 'ctrlGap'),
    ctrlGapLeft: readNumber(config, 'ctrlGapLeft'),
    ctrlGapRight: readNumber(config, 'ctrlGapRight'),
    insetTop: readNumber(config, 'insetTop'),
    insetBottom: readNumber(config, 'insetBottom'),
    glowPad: readNumber(config, 'glowPad'),
    glowStrength: readNumber(config, 'glowStrength'),
    showLabels: readFlag(config, 'showLabels'),
    wrapLabels: readFlag(config, 'wrapLabels'),
    compact: readFlag(config, 'compact'),
    hideNewSession: readFlag(config, 'hideNewSession'),
    pinGrid: readFlag(config, 'pinGrid'),
    trayCols: readNumber(config, 'trayCols'),
    trayRows: readNumber(config, 'trayRows'),
    trayCell: readNumber(config, 'trayCell'),
    trayGap: readNumber(config, 'trayGap'),
    alignX: readChoice(config, 'alignX', ALIGN_X),
    alignY: readChoice(config, 'alignY', ALIGN_Y),
    labelFont: readNumber(config, 'labelFont'),
    glyphSize: readNumber(config, 'glyphSize'),
    lockSizes: readFlag(config, 'lockSizes'),
  }
}

/**
 * Write a JSON response.
 * @param response - http response.
 * @param status - status code.
 * @param payload - body.
 */
function sendJson(response, status, payload) {
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(body)
}

/**
 * Cordis entry point: registers the defaults route wherever a web server runs.
 * @param ctx - plugin context.
 * @param config - composition entry.
 */
export function apply(ctx, config) {
  const defaults = readDefaults(config)
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => guardedServer(webCtx.webServer, webCtx).register({
      kind: 'exact',
      path: ROUTE_CONFIG,
      handler: (request, response) => {
        if (request.method !== 'GET') {
          response.writeHead(405, { allow: 'GET' })
          response.end()
          return
        }
        sendJson(response, 200, { ok: true, config: defaults })
      },
    }), 'panels-grid: config route')
  })
}

export default { name, inject, apply }
