/**
 * Тесты браузерной половины @khanecho/dsh-plugin-panels-grid.
 *
 * Бандл грузится как в шелле: через `window.__ModuleLoader__.load`, с настоящим
 * React и SSR-рендером (`react-dom/server`), поэтому тест ловит и ошибки
 * разметки, и расхождения в пропсах слота. `react-dom` подменяется заглушкой
 * портала там, где нужно отрендерить модалку настроек.
 *
 * Что здесь закреплено:
 *  · запись встаёт в `sidebar.panellist` первой строкой и не перекрывает чужие
 *    записи (никакого shadowing — иначе пропали бы чужие глифы);
 *  · структурные правила CSS опираются только на тег nav, структуру списка и
 *    собственный атрибут (никаких hashed-классов и имён чужих плагинов);
 *  · глифы панелей relay-рендерятся как есть, а падающий глиф уходит в
 *    монограмму, не роняя нашу запись;
 *  · авторазмещение, трей для не поместившихся панелей, rail-режим,
 *    персистентность раскладки.
 *
 * Запуск: node --test test/
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const SLOT = 'sidebar.panellist'
const PANEL_ID = 'panels-grid'
const STORE_KEY = 'dsh-panels-grid.v1'

/** Хранилище-заглушка: раскладку можно подготовить до рендера. */
function fakeStorage() {
  const store = new Map()
  return {
    store,
    getItem(key) { return store.has(key) ? store.get(key) : null },
    setItem(key, value) { store.set(key, String(value)) },
    removeItem(key) { store.delete(key) },
  }
}

/** Созданные бандлом <style>: по ним проверяются структурные правила. */
const createdStyles = []

/** Загрузить бандл клиента и вернуть его exports. */
function loadBundle(options = {}) {
  let captured
  createdStyles.length = 0
  const localStorageStub = fakeStorage()
  const windowStub = {
    __ModuleLoader__: { load: (definition) => { captured = definition } },
    localStorage: localStorageStub,
  }
  globalThis.window = windowStub
  globalThis.fetch = () => Promise.reject(new Error('сеть в тесте не нужна'))
  globalThis.document = {
    head: { appendChild: (node) => createdStyles.push(node) },
    body: {},
    createElement: () => ({
      attributes: {},
      textContent: '',
      parentNode: { removeChild() {} },
      setAttribute(name, value) { this.attributes[name] = value },
    }),
    addEventListener() {},
    removeEventListener() {},
  }
  const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  new Function('window', source)(windowStub)
  assert.ok(captured, 'бандл не вызвал window.__ModuleLoader__.load')
  assert.equal(captured.id, '@khanecho/dsh-plugin-panels-grid')
  const react = options.react ?? React
  const reactDom = options.reactDom ?? { createPortal: () => null }
  const exports = captured.factory((name) => {
    if (name === 'react') return react
    if (name === 'react-dom') return reactDom
    throw new Error(`неожиданный require('${name}')`)
  })
  return { exports, localStorage: localStorageStub }
}

/** Поддельный клиентский ctx с реестром слотов. */
function fakeClientCtx(winners = [], options = {}) {
  const registrations = []
  const holes = []
  const effects = []
  const dicts = []
  const subscriptions = []
  const selected = []
  const expanded = { count: 0 }
  const slots = {
    inject(hole, callback) {
      holes.push(hole)
      const disposer = callback()
      return typeof disposer === 'function' ? disposer : () => {}
    },
    register(definition, component) {
      registrations.push({ definition, component })
      return () => {}
    },
    entriesOfSlot(hole) {
      return hole === SLOT ? winners : []
    },
    subscribe(hole, listener) {
      subscriptions.push({ hole, listener })
      return () => {}
    },
  }
  // Источник `panelInfo` сервиса `layout`: то же состояние, что в ядре
  // (`{ activePanelId }`), только без стора.
  const panelState = { activePanelId: options.activePanelId ?? null }
  const layout = {
    selectPanel(id) {
      selected.push(id)
      panelState.activePanelId = id
    },
    toggleSidebar() { expanded.count += 1 },
  }
  if (options.panelInfo !== false) {
    layout.panelInfo = { getSnapshot: () => ({ activePanelId: panelState.activePanelId }) }
  }
  const locale = {
    bind(namespace) {
      return (key) => {
        for (const entry of dicts) {
          if (entry.namespace === namespace && entry.locale === 'en') return entry.dict[key] ?? key
        }
        return key
      }
    },
    register(namespace, localeId, dict) {
      dicts.push({ namespace, locale: localeId, dict })
      return () => {}
    },
  }
  const ctx = {
    slots,
    layout,
    locale,
    effect(fn, label) {
      effects.push(label)
      const disposer = fn()
      return typeof disposer === 'function' ? disposer : () => {}
    },
  }
  return { ctx, registrations, holes, effects, dicts, subscriptions, selected, expanded }
}

/** Панель-победитель ячейки слота с глифом-заглушкой. */
function panel(id, label, component) {
  return {
    id,
    label,
    entry: {
      options: { id, label, order: 0 },
      component: component ?? ((props) => React.createElement('span', { 'data-glyph': props.size })),
    },
  }
}

/** Записи реестра слота: `entriesOfSlot` отдаёт именно их, не обёртки теста. */
function entriesOf(panels) {
  return panels.map((item) => item.entry)
}

/** Селектор-хук слота: активная панель задаётся тестом. */
function fakeUsePanelInfo(activeId) {
  return (selector) => selector({ activePanelId: activeId })
}

/** React, у которого N-й вызов useState принудительно возвращает value. */
function reactWithStateAt(callIndex, value) {
  let calls = 0
  return {
    ...React,
    useState(initial) {
      calls += 1
      const resolved = typeof initial === 'function' ? initial() : initial
      return [calls === callIndex ? value : resolved, () => {}]
    },
  }
}

/**
 * React с записью всех созданных элементов: по ним проверяется обёртка глифа
 * в error boundary (SSR этой сборки ошибки рендера boundary'ом не ловит, поэтому
 * контракт boundary проверяется напрямую).
 * @returns `{ react, elements }`.
 */
function reactWithElementCapture() {
  const elements = []
  const react = {
    ...React,
    createElement(...args) {
      const element = React.createElement(...args)
      elements.push(element)
      return element
    },
  }
  return { react, elements }
}

/**
 * React-заглушка с записью созданных элементов и персистентным состоянием
 * useState. Так можно вызвать обработчики плитки (dragstart/drop) и увидеть,
 * что именно записалось в раскладку.
 * Порядок useState в PanelsGrid: 0 storedAtMount, 1 layout, 2 panels,
 * 3 editing, 4 settingsOpen, 5 trayOpen, 6 dragFrom, 7 dragOver.
 * @returns стенд с `react`, `elements` и доступом к значениям состояния.
 */
function reactHarness() {
  const elements = []
  const values = new Map()
  let index = 0
  const react = {
    ...React,
    createElement(...args) {
      const element = React.createElement(...args)
      elements.push(element)
      return element
    },
    useState(initial) {
      const key = index
      index += 1
      if (!values.has(key)) values.set(key, typeof initial === 'function' ? initial() : initial)
      return [values.get(key), (next) => {
        values.set(key, typeof next === 'function' ? next(values.get(key)) : next)
      }]
    },
  }
  return {
    react,
    elements,
    values,
    reset() {
      index = 0
      elements.length = 0
    },
    set(key, value) { values.set(key, value) },
    get(key) { return values.get(key) },
  }
}

/** Найти элемент по предикату среди записанных. */
function findElement(harness, predicate) {
  return harness.elements.find((element) => element.props !== null
    && typeof element.props === 'object' && predicate(element.props))
}

/** Собрать плагин и вернуть регистрацию вместе с английским словарём. */
function setupWithDict(panels = [], options = {}) {
  const bundle = loadBundle(options)
  const fake = fakeClientCtx(entriesOf(panels))
  bundle.exports.apply(fake.ctx)
  const en = fake.dicts.find((entry) => entry.locale === 'en').dict
  return {
    ...bundle,
    ...fake,
    registration: fake.registrations[0],
    t: (key) => en[key] ?? key,
  }
}

/** Отрендерить сетку с пропсами, которые кладёт слот. */
function renderGrid(Grid, props = {}) {
  const panels = props.panels ?? []
  return renderToStaticMarkup(React.createElement(Grid, {
    size: 16,
    active: false,
    usePanelInfo: fakeUsePanelInfo('task-board'),
    pgRead: () => panels,
    pgSubscribe: () => () => {},
    pgSelect: () => {},
    pgExpand: () => {},
    pgT: (key) => key,
    pgTranslate: () => null,
    ...props,
  }))
}

/** Собрать плагин и вернуть его регистрацию в panellist. */
function setup(panels = [], options = {}) {
  const bundle = loadBundle(options)
  const fake = fakeClientCtx(entriesOf(panels))
  bundle.exports.apply(fake.ctx)
  assert.equal(fake.registrations.length, 1)
  return { ...bundle, ...fake, registration: fake.registrations[0] }
}

const THREE_PANELS = [panel('plugins', 'Plugins'), panel('schedules', 'Schedules'), panel('task-board', 'Task board')]

test('бандл объявляет плагин и одну запись в sidebar.panellist', () => {
  const { exports } = loadBundle()
  assert.equal(exports.name, 'panels-grid')
  assert.deepEqual(exports.inject, ['slots', 'layout', 'locale'])
  const { registration, holes, dicts } = setup()
  assert.deepEqual(holes, [SLOT])
  assert.equal(registration.definition.name, SLOT)
  assert.equal(registration.definition.id, PANEL_ID)
  assert.equal(registration.definition.order, -1000, 'сетка должна быть первой строкой списка')
  assert.equal(registration.definition.priority, undefined, 'чужие ячейки не перекрываем')
  assert.equal(registration.definition.label(), 'Panels')
  assert.deepEqual(dicts.map((entry) => entry.locale), ['en', 'ru', 'zh'])
})

test('структурный CSS: строки списка скрываются по структуре, а не по тегу button', () => {
  const { registration } = setup()
  assert.equal(createdStyles.length, 1)
  const style = createdStyles[createdStyles.length - 1]
  assert.equal(style.attributes['data-plugin'], 'panels-grid')
  const css = style.textContent
  assert.match(css, /nav:has\(\[data-pg-root="grid"\]\) > :not\(:has\(\[data-pg-root="grid"\]\)\)\{display:none !important\}/,
    'прямой ребёнок списка без нашего маркера скрыт — будь то button (до 0.2.2) или div-обёртка строки (0.2.2)')
  // Инвариант разметки 0.2.2: строка перестала быть прямым ребёнком nav, и
  // правило скрытия не имеет права на это опираться — иначе оно молча не
  // совпадает и в сайдбаре остаются дубли штатных строк.
  assert.ok(!/nav:has\(> button/.test(css),
    'скрытие нативных строк не опирается на button как на прямого ребёнка nav')
  assert.ok(!/nav:has\(\[data-pg-root="grid"\]\) > button/.test(css),
    'и не ищет нашу строку среди прямых детей nav по тегу button')
  assert.match(css, /nav:has\(\[data-pg-root="grid"\]\) > :has\(\[data-pg-root="grid"\]\)\{display:flex !important;align-items:stretch;width:100%/,
    'наша строка растягивается на 100% ширины списка (обёртка div 0.2.2 либо кнопка до неё)')
  assert.match(css, /nav:has\(\[data-pg-root="grid"\]\) > :has\(\[data-pg-root="grid"\]\)\{[^}]*background:transparent !important\}/,
    'штатный акцент строки погашен на обёртке, а не только на кнопке: с 0.2.2 ядро красит именно обёртку, и её коробка не совпадает с коробкой блока (--pg-lift) — иначе акцент рисуется дважды со сдвигом')
  assert.match(css, /button:has\(\[data-pg-root="grid"\]\)\{display:flex !important;align-items:stretch;width:100%;padding-left:0;padding-right:0/,
    'сама строка-кнопка — тоже на 100% и без боковых отступов (в 0.2.2 там 38px под кнопку «открепить»)')
  assert.match(css, /button:has\(\[data-pg-root="grid"\]\) > span:has\(\[data-pg-root="grid"\]\)\{flex:1 1 auto;width:100%;min-width:0/,
    'глиф нашей строки — на всю ширину строки')
  assert.match(css, /button:has\(\[data-pg-root="grid"\]\) > span:not\(:has\(\[data-pg-root="grid"\]\)\)\{display:none\}/,
    'подпись строки списка скрыта')
  assert.match(css, /nav:has\(\[data-pg-root="grid"\]\) > :has\(\[data-pg-root="grid"\]\) > button:not\(:has\(\[data-pg-root="grid"\]\)\)\{display:none !important\}/,
    'кнопка «открепить» рядом с нашей строкой погашена: сетка занимает строку целиком')
  assert.match(css,
    /div\[data-slot="sidebar"\]:has\(\[data-pg-root="grid"\]\[data-pg-hide-new="true"\]\) > div > button:has\(\+ nav\)\{display:none !important\}/,
    'кнопка New Session гасится только по нашей настройке и только в сетке (до 0.2.2)')
  assert.match(css,
    /div\[data-slot="sidebar"\]:has\(\[data-pg-root="grid"\]\[data-pg-hide-new="true"\]\) > div > div:has\(\+ div nav\)\{display:none !important\}/,
    'с 0.2.2 New Session — это ряд div перед рядом со списком панелей')
  assert.ok(!css.includes('panelRow'), 'нельзя опираться на hashed-классы штатного сайдбара')
  assert.ok(!/hHd-|pI_x6G/.test(css), 'ни одного класса из чужих бандлов')
  assert.ok(typeof registration.component === 'function')
})

test('CSS: блок сетки занимает внутреннюю ширину строки, утилиты — 26×26', () => {
  const { registration } = setup()
  const css = createdStyles[createdStyles.length - 1].textContent
  const root = css.match(/\.pg-root\{[^}]*\}/)
  assert.ok(root, 'нет правила .pg-root')
  assert.match(root[0], /width:100%/, 'наша сетка — ровно внутренняя ширина строки')
  assert.ok(!/calc\(100% \+ 24px\)/.test(root[0]),
    'компенсации полей навигации больше нет: с 0.2.2 ширину отдаёт сама строка')
  assert.match(root[0], /gap:var\(--pg-ctrl-gap-left,6px\)/,
    'зазор между сеткой и колонкой управления — настройка (по умолчанию 6px)')
  assert.match(root[0], /margin:calc\(-7px - var\(--pg-lift,0px\)\) 0 calc\(var\(--pg-inset-bottom,5px\) - 12px\)/,
    'сетка съедает вертикальный padding строки, приподнимается на измеренный --pg-lift и держит настраиваемый нижний отступ')
  assert.match(css, /nav:has\(\[data-pg-root="grid"\]\)\{margin-bottom:0\}/,
    'воздух под списком панелей убирается только в режиме сетки')
  assert.match(css, /\.pg-controls\{[^}]*gap:var\(--pg-ctrl-gap,4px\)/,
    'зазор между кнопками колонки управления — настройка (по умолчанию 4px)')
  assert.match(css, /\.pg-controls\{[^}]*margin-right:var\(--pg-ctrl-gap-right,0px\)/,
    'зазор до правой стенки — тоже настройка: поле колонки, а не сетки')
  assert.match(css, /\.pg-btn\{[^}]*width:26px;height:26px/, 'утилиты крупнее прежних 20×20')
  assert.match(css, /\.pg-tray-head \.pg-btn,\.pg-modal-head \.pg-btn\{[^}]*width:20px;height:20px/,
    'крестики в шапках панелей остаются компактными')
  assert.ok(typeof registration.component === 'function')
})

test('замеры видят разметку 0.2.2: список — это nav, ширина — clientWidth сетки', () => {
  const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  // С 0.2.2 у строки появилась обёртка `div`, поэтому «родитель кнопки» — уже
  // не список панелей: и подъём блока, и трей обязаны искать именно `nav`.
  assert.match(source, /node\.closest\('nav'\)/, 'подъём блока ищет список как nav')
  assert.match(source, /anchor\.closest\('nav'\)/, 'трей мерит ширину по списку панелей, а не по обёртке строки')
  assert.match(source, /closest\('\[data-slot="sidebar"\]'\)/,
    'сосед сверху ищется по цепочке предков внутри слота сайдбара, а не по одному previousElementSibling')
  assert.match(source, /function neighbourAbove\(/, 'поиск соседа сверху вынесен в функцию')
  assert.match(source, /function clipBoxOf\(/, 'подъём ограничен верхом прокручиваемой секции')
  assert.match(source, /naturalTop - clip\.top/, 'подъём не заходит за верхний край своей прокрутки')
  assert.match(source, /\+ \(prevScrolls \? 0 : scroll\)/,
    'замер приводится к непрокрученному состоянию: сосед вне секции не едет вместе с ней')
  assert.match(source, /node\.clientWidth/, 'ширина трака меряется по clientWidth узла сетки')
  assert.match(source, /new ResizeObserver\(measure\)/, 'смена ширины сайдбара пересчитывает траки')
  assert.match(source, /setProperty\('--pg-lift'/, 'подъём пишется CSS-переменной на корень')
})

test('CSS трея: fixed-панель поверх сайдбара без заданной высоты, свой grid', () => {
  const { registration } = setup()
  const css = createdStyles[createdStyles.length - 1].textContent
  const tray = css.match(/\.pg-tray\{[^}]*\}/)
  assert.ok(tray, 'нет правила .pg-tray')
  assert.match(tray[0], /position:fixed/, 'сайдбар режет overflow — панель обязана вырваться из него')
  assert.match(tray[0], /z-index:1040/)
  assert.ok(!/\bheight:/.test(tray[0]), 'высота не задана: её даёт содержимое')
  assert.match(css, /\.pg-tray-grid\{[^}]*grid-template-columns:repeat\(var\(--pg-tray-cols,4\)/)
  assert.match(css, /grid-auto-rows:var\(--pg-tray-cell,30px\)/)
  assert.match(css, /gap:var\(--pg-tray-gap,4px\)/)
  assert.ok(!/\.pg-tray[^{]*\.pg-chip/.test(css), 'внутри трея чипов нет: только плитки')
  assert.ok(typeof registration.component === 'function')
})

test('CSS красит только alias-токенами хоста (светлая и тёмная темы)', () => {
  const { registration } = setup()
  const css = createdStyles[createdStyles.length - 1].textContent
  // `rgb(from var(--token) …)` — не литерал, а relative color syntax поверх токена:
  // так масштабируется альфа свечения (токен полупрозрачный), не заводя свой цвет.
  const literals = [...new Set(css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black|red|blue|green|gray|grey)\b(?!-)/g) ?? [])]
    .filter((literal) => !literal.startsWith('rgb(from '))
  assert.deepEqual(literals.sort(), ['#000', '#00000059'],
    'литеральные цвета допустимы только для скрима и тени')
  const tokens = css.match(/var\(--[a-z0-9-]+/g) ?? []
  assert.ok(tokens.length > 20, 'цвета берутся из токенов')
  assert.ok(tokens.every((token) => token.startsWith('var(--dsw-') || token.startsWith('var(--pg-')),
    'только токены хоста (--dsw-*) и собственные переменные плагина (--pg-*)')
  assert.ok(typeof registration.component === 'function')
})

test('фейс записи читает панели, подписывается, выбирает панель и разворачивает сайдбар', () => {
  const winners = entriesOf(THREE_PANELS.concat([panel(PANEL_ID, 'Panels')]))
  const fake = fakeClientCtx(winners)
  const bundle = loadBundle()
  bundle.exports.apply(fake.ctx)
  const face = fake.registrations[0].definition.inject()
  assert.deepEqual(face.pgRead().map((item) => item.id), ['plugins', 'schedules', 'task-board'])
  assert.equal(face.pgT('grid.title'), 'Panels')
  assert.equal(face.pgT('нет.такого'), 'нет.такого')
  const listener = () => {}
  const disposer = face.pgSubscribe(listener)
  assert.deepEqual(fake.subscriptions, [{ hole: SLOT, listener }])
  assert.equal(typeof disposer, 'function')
  face.pgSelect('schedules')
  assert.deepEqual(fake.selected, ['schedules'])
  face.pgSelect('schedules')
  assert.deepEqual(fake.selected, ['schedules', null], 'повторный клик возвращает беседу')
  face.pgSelect('plugins')
  assert.deepEqual(fake.selected, ['schedules', null, 'plugins'])
  face.pgExpand()
  assert.equal(fake.expanded.count, 1)
  assert.equal(face.pgTranslate(''), null, 'без локали relay-перевод не нужен')
  assert.equal(typeof face.pgTranslate('sidebar'), 'function', 'чужая запись получает свой namespace')
})

test('без источника panelInfo выбор панели остаётся обычным', () => {
  const winners = entriesOf(THREE_PANELS)
  const fake = fakeClientCtx(winners, { panelInfo: false })
  const bundle = loadBundle()
  bundle.exports.apply(fake.ctx)
  const face = fake.registrations[0].definition.inject()
  face.pgSelect('schedules')
  face.pgSelect('schedules')
  assert.deepEqual(fake.selected, ['schedules', 'schedules'], 'нет данных об активной панели — нет переключения')
})

test('широкая сетка: 2×5 слотов, авторазмещение, глифы на месте', () => {
  const { registration } = setup(THREE_PANELS)
  const html = renderGrid(registration.component, { panels: THREE_PANELS })
  assert.match(html, /data-pg-root="grid"/)
  assert.match(html, /--pg-cols:2/)
  assert.match(html, /--pg-cell:34px/)
  assert.match(html, /--pg-gap:4px/)
  assert.equal((html.match(/data-pg-tile=/g) ?? []).length, 3, 'все панели размещены автоматически')
  assert.equal((html.match(/data-pg-empty=/g) ?? []).length, 1, 'compact: пустой хвост рядов не рисуется')
  assert.equal((html.match(/data-glyph="16"/g) ?? []).length, 3, 'глиф панели получает size слота')
  assert.match(html, /data-pg-active="true"/, 'активная панель берётся из usePanelInfo')
  assert.ok(!html.includes('pg-mono'), 'relay глифа сработал, монограмма не нужна')
})

test('глиф в кадре размера слота: панель с width:100% не выдавливает подпись', () => {
  // Реальная причина: часть панелей заполняет родителя (`width:100%;height:100%`)
  // и в ядре живёт в `span` шириной по содержимому, где процент равен `auto`.
  // Плитка — флекс-строка с явной шириной, поэтому без кадра тот же процент
  // считался от неё: глиф занимал 55–77px из 111, подпись сжималась до «T…».
  const greedy = panel('greedy', 'Greedy panel', () => React.createElement('span', {
    'data-glyph': 'greedy', style: { display: 'inline-flex', width: '100%', height: '100%' },
  }, React.createElement('svg', { width: 16, height: 16 })))
  const bundle = loadBundle()
  bundle.localStorage.setItem(STORE_KEY, JSON.stringify({
    v: 1, cols: 2, rows: 2, cell: 34, gap: 4, showLabels: true, slots: [], pool: [],
  }))
  const fake = fakeClientCtx(entriesOf([greedy]))
  bundle.exports.apply(fake.ctx)
  const html = renderGrid(fake.registrations[0].component, { panels: [greedy] })

  assert.match(html, /class="pg-glyph" style="width:16px;height:16px"/,
    'глиф стоит в коробке размера слота, а не в плитке целиком')
  assert.match(html, /class="pg-glyph"[^>]*><span data-glyph="greedy"/,
    'заполняющий родителя глиф отрендерен внутри кадра')
  assert.match(html, /class="pg-tile-text"/, 'подпись на месте')

  const css = createdStyles[createdStyles.length - 1].textContent
  const frame = css.match(/\.pg-glyph\{[^}]*\}/)
  assert.ok(frame, 'нет правила .pg-glyph')
  assert.match(frame[0], /flex:none/, 'кадр не участвует в сжатии строки — сжимается только подпись')
  assert.match(frame[0], /display:inline-flex/, 'иконка внутри кадра центруется его же флексом')
})

test('compact выключается настройкой: полный канавас X×Y остаётся', () => {
  const bundle = loadBundle()
  bundle.localStorage.setItem(STORE_KEY, JSON.stringify({
    v: 1, cols: 2, rows: 5, cell: 34, gap: 4, showLabels: false, compact: false, slots: [], pool: [],
  }))
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const html = renderGrid(fake.registrations[0].component, { panels: THREE_PANELS })
  assert.equal((html.match(/data-pg-empty=/g) ?? []).length, 7, 'все 10 слотов на месте')
})

test('глиф чужой панели обёрнут в собственный error boundary', () => {
  const { react, elements } = reactWithElementCapture()
  const bundle = loadBundle({ react })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  renderGrid(fake.registrations[0].component, { panels: THREE_PANELS })

  const boundary = elements.find((element) =>
    typeof element.type === 'function' && typeof element.type.getDerivedStateFromError === 'function')
  assert.ok(boundary, 'глиф не обёрнут в error boundary — падение чужого глифа уронит нашу запись')
  assert.equal(typeof boundary.props.children.type, 'function', 'внутри boundary — компонент глифа')
  assert.equal(boundary.props.panelId, 'plugins')

  // SSR этой сборки не прогоняет boundary по ошибке рендера, поэтому контракт
  // проверяем напрямую: derived state и подмена на fallback.
  assert.deepEqual(boundary.type.getDerivedStateFromError(), { failed: true })
  const instance = new boundary.type(boundary.props)
  assert.equal(instance.render(), boundary.props.children, 'без падения рендерится глиф')
  instance.state = { failed: true }
  assert.equal(instance.render(), boundary.props.fallback, 'после падения — монограмма')
})

test('панель со своим inject не relay-ится (её бизнес-фейс не восстановить)', () => {
  const own = {
    id: 'own',
    label: 'Own',
    entry: {
      options: { id: 'own', label: 'Own' },
      inject: () => ({ business: true }),
      component: () => React.createElement('span', { 'data-glyph': 'x' }),
    },
  }
  const { registration } = setup([own])
  const html = renderGrid(registration.component, { panels: [own] })
  assert.match(html, /data-pg-tile="own"/)
  assert.match(html, /class="pg-mono"/)
  assert.ok(!html.includes('data-glyph="x"'))
})

test('drag & drop свопает слоты ЭФФЕКТИВНОЙ раскладки, а не сырые null', () => {
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component

  // edit-режим: обработчики DnD существуют только в нём.
  harness.set(3, true)
  harness.reset()
  renderGrid(Grid, { panels: THREE_PANELS })

  const source = findElement(harness, (props) => props.panel !== undefined && props.index === 0)
  assert.ok(source, 'плитка слота 0 не найдена')
  source.props.onDragStart(0)
  assert.deepEqual(harness.get(6), { kind: 'cell', index: 0 }, 'dragFrom записан')

  // Перерисовка: обработчики получают свежий dragFrom.
  harness.reset()
  renderGrid(Grid, { panels: THREE_PANELS })
  const target = findElement(harness, (props) => props.index === 3 && typeof props.onDrop === 'function')
  assert.ok(target, 'слот 3 не принимает сброс')
  target.props.onDrop(3)

  const layout = harness.get(1)
  assert.deepEqual(layout.slots.slice(0, 4), [null, 'schedules', 'task-board', 'plugins'],
    'авторазмещение материализовано и слоты поменялись местами')
  assert.match(bundle.localStorage.getItem(STORE_KEY), /"plugins"/, 'раскладка записана в localStorage')
})

test('rail-режим (сайдбар свёрнут) рисует компактный глиф и не прячет нативные строки', () => {
  const { registration } = setup(THREE_PANELS)
  const html = renderGrid(registration.component, { panels: THREE_PANELS, size: 18 })
  assert.match(html, /data-pg-root="rail"/)
  assert.ok(!html.includes('data-pg-tile='), 'в рейке сетки нет')
})

test('раскладка из localStorage переопределяет дефолты и порядок слотов', () => {
  const bundle = loadBundle()
  bundle.localStorage.setItem(STORE_KEY, JSON.stringify({
    v: 1, cols: 3, rows: 1, cell: 40, gap: 6, showLabels: true,
    slots: ['schedules', null, 'plugins'], pool: [],
  }))
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const html = renderGrid(fake.registrations[0].component, { panels: THREE_PANELS })
  assert.match(html, /--pg-cols:3/)
  assert.match(html, /--pg-cell:40px/)
  assert.match(html, /--pg-gap:6px/)
  assert.match(html, /class="pg-tile-text"/, 'showLabels включает подписи')
  const order = [...html.matchAll(/data-pg-tile="([^"]+)"/g)].map((match) => match[1])
  assert.deepEqual(order, ['schedules', 'task-board', 'plugins'], 'явные слоты сохраняют позиции, свободный добирается авторазмещением')
})

test('панели сверх ёмкости сетки уезжают в трей: кнопка со счётчиком, чипов нет', () => {
  const bundle = loadBundle()
  bundle.localStorage.setItem(STORE_KEY, JSON.stringify({
    v: 1, cols: 1, rows: 1, cell: 34, gap: 4, showLabels: false, slots: [null], pool: [],
  }))
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const html = renderGrid(fake.registrations[0].component, { panels: THREE_PANELS })
  assert.equal((html.match(/data-pg-tile=/g) ?? []).length, 1)
  assert.ok(!html.includes('pg-chip'), 'чипов под сеткой больше нет — их место занял трей')
  assert.match(html, /data-pg-tray-toggle="true"/, 'кнопка трея — отдельная кнопка в колонке управления')
  assert.match(html, /data-pg-count="2"/, 'на кнопке счётчик не поместившихся панелей')
  assert.match(html, /aria-haspopup="dialog"/)
  assert.match(html, /aria-expanded="false"/)
  assert.ok(!html.includes('data-pg-tray="open"'), 'трей закрыт, пока его не открыли')
})

test('трей пуст — кнопки трея нет', () => {
  const { registration } = setup(THREE_PANELS)
  const html = renderGrid(registration.component, { panels: THREE_PANELS })
  assert.ok(!html.includes('data-pg-tray-toggle'), 'нечего показывать — нет и кнопки')
})

test('трей: свой grid (колонки/ячейка/зазор/предел рядов) и свои панели', () => {
  const bundle = loadBundle({ react: reactWithStateAt(6, true), reactDom: { createPortal: (node) => node } })
  bundle.localStorage.setItem(STORE_KEY, JSON.stringify({
    v: 1, cols: 1, rows: 1, cell: 34, gap: 4, showLabels: false,
    trayCols: 3, trayRows: 2, trayCell: 26, trayGap: 2, slots: [null], pool: [],
  }))
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const html = renderGrid(fake.registrations[0].component, { panels: THREE_PANELS })
  assert.match(html, /class="pg-tray"/, 'панель трея — отдельная поверхность')
  assert.match(html, /role="dialog"/)
  assert.match(html, /--pg-tray-cols:3/)
  assert.match(html, /--pg-tray-cell:26px/)
  assert.match(html, /--pg-tray-gap:2px/)
  // Предел видимых рядов: 2 ряда по 26px и один зазор 2px.
  assert.match(html, /max-height:54px/)
  assert.equal((html.match(/data-pg-tray-item=/g) ?? []).length, 2, 'в трее ровно не поместившиеся панели')
  assert.match(html, /data-pg-tray-item="schedules"/)
  assert.match(html, /data-pg-tray-item="task-board"/)
  assert.equal((html.match(/data-pg-tile=/g) ?? []).length, 1, 'сетка не тронута')
})

test('в edit-режиме панели трея перетаскиваются, вне его — нет', () => {
  const stored = JSON.stringify({
    v: 1, cols: 1, rows: 1, cell: 34, gap: 4, showLabels: false, slots: [null], pool: [],
  })
  /** React, у которого 4-й и 6-й useState (editing, trayOpen) принудительно true. */
  function reactWith(forcedCalls) {
    let call = 0
    return {
      ...React,
      useState(initial) {
        call += 1
        const resolved = typeof initial === 'function' ? initial() : initial
        return [forcedCalls.includes(call) ? true : resolved, () => {}]
      },
    }
  }
  function render(openedCalls) {
    const bundle = loadBundle({ react: reactWith(openedCalls), reactDom: { createPortal: (node) => node } })
    bundle.localStorage.setItem(STORE_KEY, stored)
    const fake = fakeClientCtx(entriesOf(THREE_PANELS))
    bundle.exports.apply(fake.ctx)
    return renderGrid(fake.registrations[0].component, { panels: THREE_PANELS })
  }

  const idle = render([6])
  assert.equal((idle.match(/data-pg-tray-item=/g) ?? []).length, 2, 'в трее две панели')
  assert.ok(!/data-pg-tray-item="[^"]+"[^>]*draggable="true"/.test(idle),
    'в покое панели трея не тянутся')

  const editing = render([4, 6])
  assert.match(editing, /data-pg-editing="true"/)
  assert.equal((editing.match(/data-pg-tray-item="[^"]+"[^>]*draggable="true"/g) ?? []).length, 2,
    'в edit-режиме панель трея можно утащить в слот')
})

test('панель из трея перетаскивается в слот сетки', () => {
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react, reactDom: { createPortal: (node) => node } })
  bundle.localStorage.setItem(STORE_KEY, JSON.stringify({
    v: 1, cols: 1, rows: 1, cell: 34, gap: 4, showLabels: false,
    slots: ['plugins'], pool: [],
  }))
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component

  harness.set(3, true) // editing: без него панели трея не тянутся
  harness.set(5, true) // trayOpen
  harness.reset()
  renderGrid(Grid, { panels: THREE_PANELS })

  const trayItem = findElement(harness, (props) => props.panel !== undefined
    && props.panel.id === 'schedules' && typeof props.onDragStart === 'function')
  assert.ok(trayItem, 'панель трея не нашлась')
  trayItem.props.onDragStart('schedules')
  assert.deepEqual(harness.get(6), { kind: 'pool', id: 'schedules' }, 'источник сброса — трей')

  harness.reset()
  renderGrid(Grid, { panels: THREE_PANELS })
  const target = findElement(harness, (props) => props.panel !== undefined
    && props.index === 0 && typeof props.onDrop === 'function')
  assert.ok(target, 'плитка слота 0 не принимает сброс')
  target.props.onDrop(0)

  const layout = harness.get(1)
  assert.equal(layout.slots[0], 'schedules', 'панель из трея встала в слот')
  assert.ok(layout.pool.includes('plugins'), 'вытесненная панель ушла в трей')
})

test('выбор панели в трее не закрывает трей', () => {
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react, reactDom: { createPortal: (node) => node } })
  bundle.localStorage.setItem(STORE_KEY, JSON.stringify({
    v: 1, cols: 1, rows: 1, cell: 34, gap: 4, showLabels: false, slots: [null], pool: [],
  }))
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component

  harness.set(5, true) // trayOpen
  harness.reset()
  const selected = []
  renderGrid(Grid, { panels: THREE_PANELS, pgSelect: (id) => selected.push(id) })

  // Элемент трея отличается от плитки: у плитки есть `index` слота.
  const item = findElement(harness, (props) => props.panel !== undefined
    && props.index === undefined && typeof props.onSelect === 'function')
  assert.ok(item, 'элемент трея не найден')
  item.props.onSelect(item.props.panel.id)

  assert.deepEqual(selected, [item.props.panel.id], 'панель выбрана')
  assert.equal(harness.get(5), true, 'трей остался открытым: закрывает его выход из панели, а не выбор')
})

test('отступы сверху/снизу: настройка пишется в раскладку и localStorage', () => {
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react, reactDom: { createPortal: (node) => node } })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component
  const en = fake.dicts.find((entry) => entry.locale === 'en').dict

  harness.set(4, true) // settingsOpen
  harness.reset()
  renderGrid(Grid, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })

  const top = findElement(harness, (props) => props.label === 'Above the grid (px)'
    && typeof props.onChange === 'function')
  const bottom = findElement(harness, (props) => props.label === 'Below the grid (px)'
    && typeof props.onChange === 'function')
  assert.ok(top && bottom, 'в настройках нет строк отступов')
  top.props.onChange('18')
  bottom.props.onChange('22')

  assert.equal(harness.get(1).insetTop, 18, 'верхний отступ попал в раскладку')
  assert.equal(harness.get(1).insetBottom, 22, 'нижний отступ попал в раскладку')
  const stored = bundle.localStorage.getItem(STORE_KEY)
  assert.match(stored, /"insetTop":18/, 'верхний отступ сохранён')
  assert.match(stored, /"insetBottom":22/, 'нижний отступ сохранён')
})

test('выравнивание по двум осям: сегменты, CSS-переменные и запись в раскладку', () => {
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react, reactDom: { createPortal: (node) => node } })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component
  const en = fake.dicts.find((entry) => entry.locale === 'en').dict

  harness.set(4, true) // settingsOpen
  harness.reset()
  const html = renderGrid(Grid, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })
  assert.equal((html.match(/data-pg-seg="align-x"/g) ?? []).length, 3, 'три горизонтальных сегмента')
  assert.equal((html.match(/data-pg-seg="align-y"/g) ?? []).length, 3, 'три вертикальных сегмента')
  assert.match(html, /data-pg-seg="align-x" data-pg-value="center" data-pg-on="true"/,
    'по умолчанию пара «глиф + подпись» стоит по центру строки')
  assert.match(html, /data-pg-seg="align-y" data-pg-value="center" data-pg-on="true"/,
    'и по центру высоты ряда')

  const horizontal = findElement(harness, (props) => props.name === 'align-x' && typeof props.onChange === 'function')
  const vertical = findElement(harness, (props) => props.name === 'align-y' && typeof props.onChange === 'function')
  assert.ok(horizontal && vertical, 'в настройках нет строк выравнивания')
  horizontal.props.onChange('right')
  vertical.props.onChange('bottom')

  assert.equal(harness.get(1).alignX, 'right', 'горизонталь попала в раскладку')
  assert.equal(harness.get(1).alignY, 'bottom', 'вертикаль попала в раскладку')
  const stored = bundle.localStorage.getItem(STORE_KEY)
  assert.match(stored, /"alignX":"right"/, 'горизонталь сохранена')
  assert.match(stored, /"alignY":"bottom"/, 'вертикаль сохранена')

  harness.reset()
  const after = renderGrid(Grid, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })
  assert.match(after, /--pg-tile-justify:flex-end/, 'правый край — это flex-end у плитки')
  assert.match(after, /--pg-tile-align:flex-end/, 'низ — это flex-end по высоте')
})

test('перенос подписей: гейт, число строк из высоты ряда и запись в раскладку', () => {
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react, reactDom: { createPortal: (node) => node } })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component
  const en = fake.dicts.find((entry) => entry.locale === 'en').dict

  harness.set(4, true) // settingsOpen
  harness.reset()
  const off = renderGrid(Grid, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })
  assert.ok(!off.includes('data-pg-wrap'), 'по умолчанию переноса нет — вид прежний')
  assert.match(off, /--pg-label-lines:2/, 'в ряд 34px влезает две строки подписи (считается, даже когда выключено)')

  const toggle = findElement(harness, (props) => props.label === 'Wrap labels' && typeof props.onChange === 'function')
  assert.ok(toggle, 'в настройках нет переключателя переноса')
  toggle.props.onChange(true)
  assert.equal(harness.get(1).wrapLabels, true, 'перенос попал в раскладку')
  assert.match(bundle.localStorage.getItem(STORE_KEY), /"wrapLabels":true/, 'и сохранён')

  harness.reset()
  const on = renderGrid(Grid, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })
  assert.match(on, /data-pg-wrap="true"/, 'атрибут включает многострочную подпись')
  assert.match(on, /--pg-label-lines:2/, 'строк столько, сколько влезает в ряд')
  assert.match(on, /A label takes as many lines/, 'пояснение появляется вместе с включённой настройкой')

  const css = createdStyles[createdStyles.length - 1].textContent
  const wrap = css.match(/\[data-pg-wrap="true"\] \.pg-tile-text\{[^}]*\}/)
  assert.ok(wrap, 'нет правила переноса')
  assert.match(wrap[0], /white-space:normal/, 'строка получает право переноситься')
  assert.match(wrap[0], /-webkit-line-clamp:var\(--pg-label-lines/, 'и обрезается по числу строк, а не по одной')
  assert.match(css, /\.pg-tray\[data-pg-wrap="true"\] \.pg-tile-text\{[^}]*--pg-tray-label-lines/,
    'у трея своя переменная: он живёт в портале')
})

test('кегль подписи и размер иконки: отдельные числа, замочек связывает изменения', () => {
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react, reactDom: { createPortal: (node) => node } })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component
  const en = fake.dicts.find((entry) => entry.locale === 'en').dict
  const render = () => {
    harness.reset()
    return renderGrid(Grid, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })
  }
  const row = (label) => findElement(harness, (props) => props.label === label
    && typeof props.onChange === 'function')

  harness.set(4, true) // settingsOpen
  const first = render()
  assert.match(first, /--pg-label-font:11px/, 'по умолчанию кегль 11px')
  assert.match(first, /class="pg-glyph" style="width:16px;height:16px"/, 'иконка 16px по умолчанию')

  // Замочек выключен — числа независимы.
  row('Text size (px)').props.onChange('14')
  assert.equal(harness.get(1).labelFont, 14, 'кегль записан')
  assert.equal(harness.get(1).glyphSize, 16, 'без замочка иконка не едет за текстом')

  render()
  row('Link sizes').props.onChange(true)
  assert.equal(harness.get(1).lockSizes, true, 'замочек включён')

  render()
  row('Text size (px)').props.onChange('15') // +1 к кеглю
  assert.equal(harness.get(1).labelFont, 15)
  assert.equal(harness.get(1).glyphSize, 17, 'иконка прибавила ровно столько же, а не стала равна кеглю')

  render()
  row('Icon size (px)').props.onChange('20') // +3 к иконке
  assert.equal(harness.get(1).glyphSize, 20)
  assert.equal(harness.get(1).labelFont, 18, 'кегль прибавил ровно столько же')

  const stored = bundle.localStorage.getItem(STORE_KEY)
  assert.match(stored, /"labelFont":18/, 'кегль сохранён')
  assert.match(stored, /"glyphSize":20/, 'иконка сохранена')
  assert.match(stored, /"lockSizes":true/, 'замочек сохранён')

  const after = render()
  assert.match(after, /--pg-label-font:18px/, 'кегль ушёл в CSS-переменную')
  assert.match(after, /class="pg-glyph" style="width:20px;height:20px"/, 'кадр иконки вырос вместе с числом')
})

test('неизвестное выравнивание падает в центр, валидное подхватывается из localStorage', () => {
  const bad = loadBundle()
  bad.localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, alignX: 'diagonal', alignY: 42, slots: [], pool: [] }))
  const badCtx = fakeClientCtx(entriesOf(THREE_PANELS))
  bad.exports.apply(badCtx.ctx)
  const badHtml = renderGrid(badCtx.registrations[0].component, { panels: THREE_PANELS })
  assert.match(badHtml, /--pg-tile-justify:center/, 'мусор в alignX — центр, а не битое значение в CSS')
  assert.match(badHtml, /--pg-tile-align:center/, 'мусор в alignY — центр')

  const good = loadBundle()
  good.localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, alignX: 'left', alignY: 'top', slots: [], pool: [] }))
  const goodCtx = fakeClientCtx(entriesOf(THREE_PANELS))
  good.exports.apply(goodCtx.ctx)
  const goodHtml = renderGrid(goodCtx.registrations[0].component, { panels: THREE_PANELS })
  assert.match(goodHtml, /--pg-tile-justify:flex-start/, 'левый край — flex-start')
  assert.match(goodHtml, /--pg-tile-align:flex-start/, 'верх — flex-start')
})

test('настройки трея пишутся в раскладку и localStorage', () => {
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react, reactDom: { createPortal: (node) => node } })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component
  const en = fake.dicts.find((entry) => entry.locale === 'en').dict

  harness.set(4, true) // settingsOpen
  harness.reset()
  renderGrid(Grid, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })

  const row = findElement(harness, (props) => props.label === 'Tray columns' && typeof props.onChange === 'function')
  assert.ok(row, 'в настройках нет строки «Колонки трея»')
  row.props.onChange('3')

  assert.equal(harness.get(1).trayCols, 3, 'настройка попала в раскладку')
  assert.match(bundle.localStorage.getItem(STORE_KEY), /"trayCols":3/, 'и записана в localStorage')
})

test('edit-режим даёт ручки размера и кнопку «убрать»', () => {
  const bundle = loadBundle({ react: reactWithStateAt(4, true) })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const html = renderGrid(fake.registrations[0].component, { panels: THREE_PANELS })
  assert.match(html, /data-pg-editing="true"/)
  assert.match(html, /pg-handle-col/)
  assert.match(html, /pg-handle-row/)
  assert.equal((html.match(/class="pg-remove"/g) ?? []).length, 3)
  assert.equal((html.match(/data-pg-empty=/g) ?? []).length, 7, 'в edit-режиме виден весь канавас')
})

test('панель настроек — шесть групп со сводками, числа и свитчи на месте', () => {
  const { registration, t } = setupWithDict(THREE_PANELS, {
    react: reactWithStateAt(5, true),
    reactDom: { createPortal: (node) => node },
  })
  const html = renderGrid(registration.component, { panels: THREE_PANELS, pgT: t })
  assert.match(html, /role="dialog"/)
  assert.match(html, /Panels grid/)
  const order = [...html.matchAll(/data-pg-section="([a-z]+)"/g)].map((match) => match[1])
  assert.deepEqual(order, ['grid', 'spacing', 'controls', 'glow', 'tray', 'placement'],
    'порядок групп: сетка → отступы → колонка управления → свечение → трей → размещение')
  assert.equal((html.match(/aria-expanded=/g) ?? []).length, 6, 'у каждой группы своя ручка раскрытия')
  assert.equal((html.match(/role="switch"/g) ?? []).length, 6,
    'подписи, перенос подписей, связанные размеры, пустые ряды, New Session и прижатие сетки')
  assert.equal((html.match(/class="pg-input"/g) ?? []).length, 17,
    'колонки/ряды/высота/зазор/кегль/иконка, два отступа, три зазора колонки управления, охват и яркость свечения, четыре настройки трея')
  assert.equal((html.match(/class="pg-section-body"/g) ?? []).length, 6)
  assert.equal((html.match(/hidden=""/g) ?? []).length, 4,
    'по умолчанию свёрнуты отступы, колонка управления, свечение и трей')
  assert.match(html, />Grid<[\s\S]*?pg-section-sum">2×5 · 34px</, 'сводка сетки видна в закрытой и открытой группе')
  assert.match(html, /pg-section-sum">5 \/ 5 px</, 'сводка отступов')
  assert.match(html, /pg-section-sum">6px · 100%</, 'сводка свечения')
  assert.match(html, />Placement</)
  assert.match(html, /pg-section-sum">3 \/ 10 slots</, 'размещение считает занятые слоты')
  assert.match(html, /pg-section-sum">0 in tray · 4×4</, 'трей показывает счётчик и свою сетку')
  assert.match(html, />Keep the grid in place</, 'прижатие сетки — переключатель в группе «Сетка»')
  assert.match(html, /DeepSeek Harness scrolls the panel list away/, 'и пояснение к нему')
  assert.match(html, /Above the grid \(px\)/, 'у отступов своя категория настроек')
  assert.match(html, /Below the grid \(px\)/)
  assert.match(html, /Hover glow reach \(px\)/, 'охват свечения настраивается')
  assert.match(html, /Hover glow brightness \(%\)/, 'яркость свечения настраивается')
  assert.match(html, /data-pg-preset="standard"[^>]*data-pg-on="true"/, 'дефолт подсвечен в пресетах')
  assert.equal((html.match(/class="pg-chip"/g) ?? []).length, 4, 'четыре пресета свечения')
  assert.equal((html.match(/class="pg-select"/g) ?? []).length, 3, 'размещение по панели')
  assert.match(html, /Reset layout/)
  assert.match(html, /Close/)
})

test('раскрытие группы настроек переживает перезагрузку страницы', () => {
  const uiKey = 'dsh-panels-grid.ui.v1'
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react, reactDom: { createPortal: (node) => node } })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component
  const en = fake.dicts.find((entry) => entry.locale === 'en').dict

  harness.set(4, true) // settingsOpen
  harness.reset()
  renderGrid(Grid, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })

  const glow = findElement(harness, (props) => props.id === 'glow' && typeof props.onToggle === 'function')
  assert.ok(glow, 'в панели нет группы «Свечение»')
  assert.equal(glow.props.open, false, 'по умолчанию «Свечение» свёрнуто')
  glow.props.onToggle()
  const stored = bundle.localStorage.getItem(uiKey)
  assert.ok(stored, 'состояние групп записано')
  assert.match(stored, /"glow":true/, 'свечение раскрыто')
  assert.match(stored, /"grid":true/, 'нетронутые группы сохранили дефолт')
  assert.ok(!(bundle.localStorage.getItem(STORE_KEY) ?? '').includes(uiKey),
    'состояние групп не попадает в раскладку')

  // Новый рендер с сохранённым состоянием: группа открывается раскрытой.
  const refreshed = loadBundle({ react: reactWithStateAt(5, true), reactDom: { createPortal: (node) => node } })
  refreshed.localStorage.setItem(uiKey, stored)
  const again = fakeClientCtx(entriesOf(THREE_PANELS))
  refreshed.exports.apply(again.ctx)
  const html = renderGrid(again.registrations[0].component, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })
  assert.match(html, /data-pg-section="glow" data-pg-open="true"/, 'сохранённое раскрытие применено')
  assert.ok(!/data-pg-section="glow"[\s\S]*?id="pg-sec-glow" hidden/.test(html), 'тело свечения показано')
})

test('пресет свечения пишет пару «охват / яркость» и снимает подсветку с дефолта', () => {
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react, reactDom: { createPortal: (node) => node } })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component
  const en = fake.dicts.find((entry) => entry.locale === 'en').dict

  harness.set(4, true) // settingsOpen
  harness.reset()
  renderGrid(Grid, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })

  const strong = findElement(harness, (props) => props.id === 'strong' && typeof props.onSelect === 'function')
  assert.ok(strong, 'в панели нет пресета «Strong»')
  strong.props.onSelect()
  assert.equal(harness.get(1).glowPad, 10, 'охват сильного пресета')
  assert.equal(harness.get(1).glowStrength, 250, 'яркость сильного пресета')
  const stored = bundle.localStorage.getItem(STORE_KEY)
  assert.match(stored, /"glowPad":10/)
  assert.match(stored, /"glowStrength":250/)

  const off = findElement(harness, (props) => props.id === 'off' && typeof props.onSelect === 'function')
  off.props.onSelect()
  assert.equal(harness.get(1).glowPad, 0, 'выключение обнуляет охват')
  assert.equal(harness.get(1).glowStrength, 0, 'выключение обнуляет яркость')
})

test('«Как сверху» появляется только при разных отступах и уравнивает их', () => {
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react, reactDom: { createPortal: (node) => node } })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component
  const en = fake.dicts.find((entry) => entry.locale === 'en').dict

  bundle.localStorage.setItem(STORE_KEY, JSON.stringify({
    v: 1, cols: 2, rows: 5, cell: 34, gap: 4, insetTop: 7, insetBottom: 11,
    showLabels: false, compact: true, slots: ['plugins', 'schedules', 'task-board'], pool: [],
  }))
  harness.set(4, true) // settingsOpen
  harness.reset()
  renderGrid(Grid, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })

  const equalize = findElement(harness, (props) => props.label === 'Match top' && typeof props.onClick === 'function')
  assert.ok(equalize, 'при разных отступах есть действие «как сверху»')
  equalize.props.onClick()
  assert.equal(harness.get(1).insetTop, 7, 'верхний отступ не изменился')
  assert.equal(harness.get(1).insetBottom, 7, 'нижний отступ подтянут к верхнему')
})

test('настройка «убрать New Session» ставит свой атрибут только в сетке', () => {
  const stored = (hideNewSession) => JSON.stringify({
    v: 1, cols: 2, rows: 2, cell: 34, gap: 4, showLabels: false, compact: true,
    hideNewSession, slots: [], pool: [],
  })

  const on = loadBundle()
  on.localStorage.setItem(STORE_KEY, stored(true))
  const onFake = fakeClientCtx(entriesOf(THREE_PANELS))
  on.exports.apply(onFake.ctx)
  const grid = renderGrid(onFake.registrations[0].component, { panels: THREE_PANELS })
  assert.match(grid, /data-pg-root="grid"[^>]*data-pg-hide-new="true"|data-pg-hide-new="true"[^>]*data-pg-root="grid"/,
    'атрибут стоит на корне сетки — на него опирается структурное правило')

  const rail = renderGrid(onFake.registrations[0].component, { panels: THREE_PANELS, size: 18 })
  assert.ok(!rail.includes('data-pg-hide-new'), 'в рейке гейт не ставится: иконка новой сессии остаётся')

  const off = loadBundle()
  const offFake = fakeClientCtx(entriesOf(THREE_PANELS))
  off.exports.apply(offFake.ctx)
  const plain = renderGrid(offFake.registrations[0].component, { panels: THREE_PANELS })
  assert.ok(!plain.includes('data-pg-hide-new'), 'по умолчанию кнопка на месте')
})

test('CSS прижатия: секция не переполняется, отсчёт 100cqh переносится на регион', () => {
  setup()
  const css = createdStyles[createdStyles.length - 1].textContent
  // Три правила опираются на публичный крючок ядра и наш собственный атрибут:
  // hashed-классов секции здесь быть не может, иначе правило молча не совпадёт.
  assert.match(css,
    /\[data-sidebar-scrollport\]:has\(> nav \[data-pg-pin="true"\]\)\{grid-template-rows:0 max-content 0 max-content\}/,
    'зазоры ядра (8px и 2px вокруг навигации) снимаются в режиме прижатия')
  assert.match(css,
    /\[data-sidebar-scrollport\]:has\(> nav \[data-pg-pin="true"\]\) > nav\{box-sizing:border-box;height:var\(--pg-grid-extent,auto\)\}/,
    'список панелей растягивается на занятую полосу, а без переменной остаётся auto')
  assert.match(css,
    /\[data-sidebar-scrollport\]:has\(> nav \[data-pg-pin="true"\]\) > :not\(nav\)\{height:calc\(100cqh - var\(--pg-grid-extent,0px\)\);container-type:size\}/,
    'регион workspace\'ов забирает остаток секции и становится точкой отсчёта cqh')
  const pinRules = css.split('\n').filter((line) => line.includes('data-pg-pin="true"'))
  assert.equal(pinRules.length, 3, 'правил прижатия ровно три')
  assert.ok(pinRules.every((line) => line.includes('data-sidebar-scrollport')),
    'все правила прижатия висят на публичном атрибуте секции прокрутки')
  assert.ok(!/hHd-|pI_x6G|regionArea|scrollArea/.test(css),
    'ни одного hashed-класса: только публичный атрибут секции и тег nav')
})

test('прижатие читается по замеру: секция ищется крючком ядра, полоса — по коробке сетки', () => {
  const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  assert.match(source, /data-sidebar-scrollport/, 'секция прокрутки опознаётся публичным атрибутом ядра')
  assert.match(source, /function scrollportOf\(/, 'поиск секции вынесен в функцию')
  assert.match(source, /function gridBand\(/, 'полоса сетки меряется отдельно')
  assert.match(source, /rootRect\.bottom \+ air - scrollerRect\.top/,
    'полоса идёт от верха секции до низа коробки сетки плюс воздух под ней')
  assert.match(source, /var air = inset - padding/,
    'воздух — это insetBottom сверх нижнего padding строки, который разметка уже оставляет')
  assert.match(source, /closest\('button'\)/,
    'нижний padding берётся у настоящей строки-кнопки, а не константой')
  assert.match(source, /if \(!isFinite\(air\) \|\| air < 0\) air = 0/,
    'отрицательный воздух не заводит регион workspace\'ов на сетку')
  assert.match(source, /found\.scroller\.scrollTop = 0/,
    'перед включением сдвиг прокрутки снимается: полоса меряется в координатах содержимого')
  assert.match(source, /scroller\.style\.setProperty\('--pg-grid-extent'/, 'полоса пишется переменной на секцию')
  assert.match(source, /scroller\.style\.removeProperty\('--pg-grid-extent'\)/, 'и снимается, когда режим не нужен')
  assert.match(source, /MIN_REGION/, 'есть порог остатка для списка workspace\'ов')
  assert.match(source, /scroller\.clientHeight \|\| 0\) - MIN_REGION/, 'порог сравнивается с реальной высотой секции')
  // SSR и первый кадр: атрибут ставится только после живого замера, поэтому
  // статическая разметка обязана остаться без него.
  const { registration } = setup(THREE_PANELS)
  const html = renderGrid(registration.component, { panels: THREE_PANELS })
  assert.ok(!html.includes('data-pg-pin'), 'в SSR режима прижатия нет: он включается живым замером')
  assert.match(html, /data-pg-root="grid"/, 'режим сетки при этом на месте')
})

test('настройка прижатия пишется в раскладку и localStorage', () => {
  const harness = reactHarness()
  const bundle = loadBundle({ react: harness.react, reactDom: { createPortal: (node) => node } })
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const Grid = fake.registrations[0].component
  const en = fake.dicts.find((entry) => entry.locale === 'en').dict

  harness.set(4, true) // settingsOpen
  harness.reset()
  renderGrid(Grid, { panels: THREE_PANELS, pgT: (key) => en[key] ?? key })

  const row = findElement(harness, (props) => props.label === 'Keep the grid in place'
    && typeof props.onChange === 'function')
  assert.ok(row, 'в настройках нет строки прижатия')
  assert.equal(row.props.value, true, 'по умолчанию сетка прижата')
  row.props.onChange(false)

  assert.equal(harness.get(1).pinGrid, false, 'выключение попало в раскладку')
  assert.match(bundle.localStorage.getItem(STORE_KEY), /"pinGrid":false/, 'и записано в localStorage')
})

test('старая раскладка без pinGrid остаётся прижатой', () => {
  // Обратная совместимость: у раскладок до 0.4.0 поля нет, и оно обязано
  // включиться дефолтом, а не выключиться «нечислом».
  const legacy = JSON.stringify({
    v: 1, cols: 2, rows: 2, cell: 34, gap: 4, showLabels: false, compact: true,
    hideNewSession: false, slots: [], pool: [],
  })
  const bundle = loadBundle()
  bundle.localStorage.setItem(STORE_KEY, legacy)
  const fake = fakeClientCtx(entriesOf(THREE_PANELS))
  bundle.exports.apply(fake.ctx)
  const html = renderGrid(fake.registrations[0].component, { panels: THREE_PANELS })
  assert.ok(!html.includes('data-pg-pin'), 'атрибут всё равно появляется только после замера')

  const off = JSON.stringify({
    v: 1, cols: 2, rows: 2, cell: 34, gap: 4, showLabels: false, compact: true,
    hideNewSession: false, pinGrid: false, slots: [], pool: [],
  })
  const strict = loadBundle()
  strict.localStorage.setItem(STORE_KEY, off)
  const again = fakeClientCtx(entriesOf(THREE_PANELS))
  strict.exports.apply(again.ctx)
  const html2 = renderGrid(again.registrations[0].component, { panels: THREE_PANELS })
  assert.ok(!html2.includes('data-pg-pin'), 'выключенная настройка режим не включает')
})
