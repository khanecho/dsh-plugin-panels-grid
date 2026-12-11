/**
 * Поведенческие тесты хост-половины @khanecho/dsh-plugin-panels-grid.
 *
 * Два инварианта, которые здесь закреплены:
 *
 *  1. Ни хост-половина, ни браузерный бандл не тянут пакеты харнесса. Плагин,
 *     поставленный `link:`-ом из чистого клона, разрешает импорты от своих
 *     родительских каталогов, где `node_modules` харнесса нет: импорт
 *     `@deepseek-ai/schemastery` ради Config сломал бы такую установку, а импорт
 *     клиентского пакета харнесса — ещё и уронил бы запись слота.
 *  2. Загрузчик видит `name`/`inject`/`apply` через default-экспорт:
 *     `unwrapExports(exports) === exports.default ?? exports`.
 *
 * Запуск: npm test
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

import * as ns from '../lib/index.js'

/** Нормализация экспортов ESM/CJS ровно как в cordis-plugin-loader. */
function unwrapExports(exports) {
  if (exports === null || exports === undefined) return exports
  const unwrapped = exports.default ?? exports
  if (!unwrapped.__esModule) return unwrapped
  return unwrapped.default ?? unwrapped
}

const plugin = unwrapExports(ns)

/** Исходники обеих половин. */
const hostSource = readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8')
const clientSource = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')

/** Поддельный host-ctx с сервисом webServer. */
function fakeHostCtx() {
  const routes = []
  const effects = []
  const injected = []
  const webServer = {
    register(route) {
      routes.push(route)
      return () => {}
    },
  }
  const ctx = {
    inject(services, callback) {
      injected.push(services)
      callback({
        webServer,
        effect(fn, label) {
          effects.push(label)
          return fn()
        },
      })
      return () => {}
    },
  }
  return { ctx, routes, effects, injected }
}

/** Поддельный http-ответ, собирающий код и тело. */
function fakeResponse() {
  return {
    status: undefined,
    headers: undefined,
    body: '',
    writeHead(status, headers) {
      this.status = status
      this.headers = headers
    },
    end(body) {
      if (typeof body === 'string') this.body = body
    },
  }
}

test('default-экспорт несёт name/inject/apply для загрузчика', () => {
  assert.equal(plugin.name, 'panels-grid')
  assert.deepEqual(plugin.inject, [])
  assert.equal(typeof plugin.apply, 'function')
  assert.equal(plugin.apply, ns.apply)
})

test('ни хост, ни клиент не импортируют пакеты харнесса', () => {
  const hostSpecifiers = [
    ...[...hostSource.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].map((match) => match[1]),
    ...[...hostSource.matchAll(/\bimport\s+['"]([^'"]+)['"]/g)].map((match) => match[1]),
  ]
  assert.ok(hostSpecifiers.length >= 0)
  const ownSiblings = new Set(['./route-guard.js'])
  assert.deepEqual(
    hostSpecifiers.filter((specifier) => !specifier.startsWith('node:') && !ownSiblings.has(specifier)),
    [],
    'хост-половина обязана жить на node:*-встроенных модулях и своих файлах',
  )

  // Браузерный бандл умеет require только базовые сид-слова шелла.
  const baseline = new Set(['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'])
  const clientSpecifiers = [...clientSource.matchAll(/\brequire\(['"]([^'"]+)['"]\)/g)]
    .map((match) => match[1])
  assert.deepEqual([...new Set(clientSpecifiers)].filter((specifier) => !baseline.has(specifier)), [],
    'клиентская половина не должна тянуть пакеты харнесса')
})

test('readDefaults отдаёт дефолты для пустого и мусорного входа', () => {
  const expected = {
    cols: 2, rows: 5, cell: 34, gap: 4, ctrlGap: 4, ctrlGapLeft: 6, ctrlGapRight: 0,
    insetTop: 5, insetBottom: 5,
    glowPad: 6, glowStrength: 100,
    showLabels: false, wrapLabels: false, compact: true, hideNewSession: false, pinGrid: true,
    trayCols: 4, trayRows: 4, trayCell: 30, trayGap: 4,
    alignX: 'center', alignY: 'center',
    labelFont: 11, glyphSize: 16, lockSizes: false,
  }
  assert.deepEqual(ns.readDefaults(undefined), expected)
  assert.deepEqual(ns.readDefaults(null), expected)
  assert.deepEqual(ns.readDefaults({}), expected)
  assert.deepEqual(ns.readDefaults({
    cols: 'нет', rows: null, cell: {}, gap: [], ctrlGap: [], ctrlGapLeft: 'да', ctrlGapRight: null,
    insetTop: 'да', insetBottom: null,
    glowPad: NaN, glowStrength: 'ярко', showLabels: 'да', wrapLabels: 'да', hideNewSession: 'да',
    compact: 'да', pinGrid: 'да', trayCols: null, trayRows: 'нет', trayCell: {}, trayGap: [],
    alignX: 'по диагонали', alignY: 42,
    labelFont: 'нет', glyphSize: null, lockSizes: 'да',
  }), expected)
})

test('readDefaults принимает значения оператора', () => {
  assert.deepEqual(ns.readDefaults({
    cols: 5, rows: 2, cell: 40, gap: 6, ctrlGap: 2, ctrlGapLeft: 14, ctrlGapRight: 8,
    insetTop: 12, insetBottom: 18,
    glowPad: 4, glowStrength: 60, showLabels: true, wrapLabels: true, compact: false, hideNewSession: true,
    pinGrid: false, trayCols: 3, trayRows: 2, trayCell: 26, trayGap: 2,
    alignX: 'left', alignY: 'bottom',
    labelFont: 13, glyphSize: 20, lockSizes: true,
  }), {
    cols: 5, rows: 2, cell: 40, gap: 6, ctrlGap: 2, ctrlGapLeft: 14, ctrlGapRight: 8,
    insetTop: 12, insetBottom: 18,
    glowPad: 4, glowStrength: 60, showLabels: true, wrapLabels: true, compact: false, hideNewSession: true,
    pinGrid: false, trayCols: 3, trayRows: 2, trayCell: 26, trayGap: 2,
    alignX: 'left', alignY: 'bottom',
    labelFont: 13, glyphSize: 20, lockSizes: true,
  })
})

test('readDefaults зажимает диапазоны и понимает volatile-обёртку', () => {
  const volatile = (value) => ({ get: () => value })
  assert.deepEqual(ns.readDefaults({
    cols: 999, rows: -4, cell: 10, gap: 99, ctrlGap: 99, ctrlGapLeft: volatile(-3), ctrlGapRight: 999,
    insetTop: 999, insetBottom: -5,
    glowPad: 99, glowStrength: 999,
    showLabels: volatile(true), wrapLabels: volatile(true), hideNewSession: volatile(true), pinGrid: volatile(false),
    compact: volatile(false), trayCols: 99, trayRows: 0, trayCell: volatile(5), trayGap: 99,
    alignX: volatile('right'), alignY: volatile('top'),
    labelFont: 99, glyphSize: volatile(2), lockSizes: volatile(true),
  }), {
    cols: 8, rows: 1, cell: 22, gap: 12, ctrlGap: 12, ctrlGapLeft: 0, ctrlGapRight: 24,
    insetTop: 32, insetBottom: 0,
    glowPad: 16, glowStrength: 400,
    showLabels: true, wrapLabels: true, compact: false, hideNewSession: true, pinGrid: false,
    trayCols: 6, trayRows: 1, trayCell: 22, trayGap: 12,
    alignX: 'right', alignY: 'top',
    labelFont: 20, glyphSize: 12, lockSizes: true,
  })
})

test('apply регистрирует маршрут настроек через ctx.inject(webServer)', () => {
  const { ctx, routes, injected, effects } = fakeHostCtx()
  plugin.apply(ctx, {})
  assert.deepEqual(injected, [['webServer']])
  assert.deepEqual(routes.map((route) => route.path), ['/panels-grid/config'])
  assert.deepEqual(routes.map((route) => route.kind), ['exact'])
  assert.deepEqual(effects, ['panels-grid: config route'])
})

test('GET /panels-grid/config отдаёт дефолты раскладки', () => {
  const { ctx, routes } = fakeHostCtx()
  plugin.apply(ctx, { cols: 3, rows: 2 })
  const response = fakeResponse()
  routes[0].handler({ method: 'GET', url: '/panels-grid/config' }, response)
  assert.equal(response.status, 200)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.match(response.headers['content-type'], /application\/json/)
  assert.deepEqual(JSON.parse(response.body), {
    ok: true,
    config: {
      cols: 3, rows: 2, cell: 34, gap: 4, ctrlGap: 4, ctrlGapLeft: 6, ctrlGapRight: 0,
      insetTop: 5, insetBottom: 5,
      glowPad: 6, glowStrength: 100,
      showLabels: false, wrapLabels: false, compact: true, hideNewSession: false, pinGrid: true,
      trayCols: 4, trayRows: 4, trayCell: 30, trayGap: 4,
      alignX: 'center', alignY: 'center',
      labelFont: 11, glyphSize: 16, lockSizes: false,
    },
  })
})

test('не-GET метод получает 405 с allow: GET', () => {
  const { ctx, routes } = fakeHostCtx()
  plugin.apply(ctx, {})
  const response = fakeResponse()
  routes[0].handler({ method: 'POST', url: '/panels-grid/config' }, response)
  assert.equal(response.status, 405)
  assert.equal(response.headers.allow, 'GET')
  assert.equal(response.body, '')
})

test('профиль без webServer: apply не падает и ничего не регистрирует', () => {
  const effects = []
  const ctx = {
    inject() {
      // Сервис webServer не предоставлен: callback не вызывается (как в TUI).
      return () => {}
    },
    effect(fn, label) {
      effects.push(label)
      return fn()
    },
  }
  assert.doesNotThrow(() => plugin.apply(ctx, {}))
  assert.deepEqual(effects, [])
})
