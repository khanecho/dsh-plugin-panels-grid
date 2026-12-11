/**
 * Живая проверка @khanecho/dsh-plugin-panels-grid в реальном браузере (CDP).
 *
 * SSR-тесты не показывают того, ради чего плагин написан: сколько нативных строк
 * списка панелей скрыто, сколько вертикали получил список workspace'ов, работает
 * ли настоящий drag & drop и не сыпет ли страница ошибок в консоль. Этот скрипт
 * открывает GUI DSH в headless chromium и проверяет это по DOM.
 *
 * Запуск (нужен URL GUI с токеном; без DSH_VERIFY_URL токен читается из лога):
 *
 *   npm run verify:browser
 *   DSH_VERIFY_URL='http://127.0.0.1:3080/?token=…' node tools/browser-check.mjs
 *
 * Переменные: DSH_VERIFY_CHROME (по умолчанию /usr/bin/chromium),
 * DSH_VERIFY_PORT (порт CDP), DSH_VERIFY_OUT (куда класть скриншоты).
 * Ненулевой код возврата — проверка не прошла. Лежит вне test/, поэтому `npm test` его не запускает.
 */

import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'

const SLOT = 'sidebar.panellist'
const PANEL_ID = 'panels-grid'
const STORE_KEY = 'dsh-panels-grid.v1'
const UI_KEY = 'dsh-panels-grid.ui.v1'
const PORT = Number(process.env.DSH_VERIFY_PORT ?? 9338)
const OUT = process.env.DSH_VERIFY_OUT ?? join(tmpdir(), 'panels-grid-browser-check')
const CHROME = process.env.DSH_VERIFY_CHROME ?? '/usr/bin/chromium'

/** Взять URL GUI: из окружения либо из последней строки лога `dsh web`. */
function resolveUrl() {
  if (process.env.DSH_VERIFY_URL) return process.env.DSH_VERIFY_URL
  const logPath = join(process.env.XDG_STATE_HOME ?? join(homedir(), '.local', 'state'), 'dsh', 'dsh-web.log')
  const log = readFileSync(logPath, 'utf8')
  const matches = [...log.matchAll(/http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+/g)]
  if (matches.length === 0) throw new Error(`в ${logPath} нет URL с токеном; задайте DSH_VERIFY_URL`)
  return matches[matches.length - 1][0]
}

const failures = []
let checks = 0
/**
 * Проверка одного утверждения.
 * @param label - что проверяем.
 * @param ok - результат.
 * @param detail - подробность для отчёта.
 */
function check(label, ok, detail) {
  checks += 1
  if (ok) {
    console.log(`  ok  ${label}`)
    return
  }
  failures.push(label + (detail === undefined ? '' : ` — ${JSON.stringify(detail)}`))
  console.log(`  FAIL ${label}${detail === undefined ? '' : ' — ' + JSON.stringify(detail)}`)
}

mkdirSync(OUT, { recursive: true })
const URL_APP = resolveUrl()
console.log('URL:', URL_APP.replace(/token=.*/, 'token=…'))

const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'panels-grid-check-'))}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu',
  '--disable-dev-shm-usage', '--hide-scrollbars', '--window-size=1440,900',
  'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] })

for (let i = 0; i < 160; i += 1) {
  try {
    if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break
  } catch (error) { /* браузер ещё поднимается */ }
  await new Promise((resolve) => setTimeout(resolve, 250))
}

const created = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(URL_APP)}`, { method: 'PUT' })
const target = await created.json()
const socket = new WebSocket(target.webSocketDebuggerUrl)
const pending = new Map()
const events = []
let nextId = 1
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  if (message.id !== undefined && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id)
    pending.delete(message.id)
    if (message.error) reject(new Error(JSON.stringify(message.error)))
    else resolve(message.result)
    return
  }
  events.push(message)
})
await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId
  nextId += 1
  pending.set(id, { resolve, reject })
  socket.send(JSON.stringify({ id, method, params }))
})
const evaluate = async (expression) => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'evaluate failed')
  return result.result.value
}
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const shot = async (name) => {
  const result = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(OUT, name), Buffer.from(result.data, 'base64'))
}

/**
 * Строка «New Session»: с 0.2.2 это ряд `div` перед рядом, в котором живёт
 * список панелей (до 0.2.2 — кнопка прямо перед `nav`).
 */
const NEW_SESSION_ROW = `document.querySelector('div[data-slot="sidebar"] > div > div:has(+ div nav), div[data-slot="sidebar"] > div > button:has(+ nav)')`

/** Снять состояние сетки из DOM. */
const STATE = `(() => {
  const root = document.querySelector('[data-pg-root]')
  if (!root) return { present: false }
  const mode = root.getAttribute('data-pg-root')
  const grid = root.querySelector('.pg-grid')
  const row = root.closest('button')
  // С 0.2.2 у строки появилась обёртка div: родитель кнопки — уже не список.
  const nav = root.closest('nav')
  const region = nav ? nav.nextElementSibling : null
  const children = nav ? [...nav.children] : []
  const tiles = [...root.querySelectorAll('[data-pg-tile]')].map((node) => ({
    id: node.getAttribute('data-pg-tile'),
    svg: node.querySelectorAll('svg').length,
    monogram: node.querySelector('.pg-mono') !== null,
    active: node.getAttribute('data-pg-active') === 'true',
  }))
  const trayToggle = root.querySelector('[data-pg-tray-toggle]')
  const trayCount = Number(trayToggle ? trayToggle.getAttribute('data-pg-count') : 0)
  return {
    present: true,
    mode,
    navChildren: children.length,
    navVisible: children.filter((node) => getComputedStyle(node).display !== 'none').length,
    navHidden: children.filter((node) => getComputedStyle(node).display === 'none')
      .map((node) => node.getAttribute('aria-label')),
    rowHeight: row ? Math.round(row.getBoundingClientRect().height) : null,
    gridWidth: grid ? Math.round(grid.getBoundingClientRect().width) : null,
    // Сетка должна занимать почти всю ширину сайдбара: остаётся по 10px с боков.
    rootBox: {
      left: Math.round(root.getBoundingClientRect().left),
      right: Math.round(root.getBoundingClientRect().right),
      width: Math.round(root.getBoundingClientRect().width),
    },
    sidebarBox: (() => {
      const column = document.querySelector('div[data-slot="sidebar"]')
        ? document.querySelector('div[data-slot="sidebar"]').closest('div[class*="sidebarCol"]')
        : null
      if (!column) return null
      const box = column.getBoundingClientRect()
      return { left: Math.round(box.left), right: Math.round(box.right), width: Math.round(box.width) }
    })(),
    regionHeight: region ? Math.round(region.getBoundingClientRect().height) : null,
    tiles,
    empties: root.querySelectorAll('[data-pg-empty]').length,
    // Число панелей — по своим же данным: плитки + счётчик трея. Дети nav
    // для этого больше не годятся: с 0.2.2 там ещё обёртки строк и кнопка «ещё».
    panels: tiles.length + (isFinite(trayCount) ? trayCount : 0),
    trayToggle: !!trayToggle,
    trayCount: isFinite(trayCount) ? trayCount : 0,
    controls: [...root.querySelectorAll('.pg-btn')].map((node) => node.getAttribute('aria-label')),
    // Геометрия кнопок шапки: чужой плагин с тем же префиксом класса
    // (padding 0 12px при ширине 20px) схлопывал глиф до нуля — иконки пропадали.
    controlBoxes: [...root.querySelectorAll('.pg-controls .pg-btn')].map((node) => {
      const style = getComputedStyle(node)
      const glyph = node.querySelector('svg')
      const box = node.getBoundingClientRect()
      return {
        label: node.getAttribute('aria-label'),
        width: Math.round(box.width),
        height: Math.round(box.height),
        padding: style.padding,
        glyphWidth: glyph ? Math.round(glyph.getBoundingClientRect().width) : 0,
      }
    }),
    rowText: (row ? row.innerText : '').trim(),
    // Вертикальный воздух вокруг блока сетки: сосед сверху (шапка или кнопка
    // New Session) и пилюля Tasks снизу. Оба зазора обязаны быть одинаковыми.
    vertical: (() => {
      // Сосед сверху: до 0.2.2 — предыдущий элемент самого nav, с 0.2.2 —
      // первый непустой предыдущий элемент по цепочке предков (список панелей
      // лежит в секции прокрутки). Выше слота сайдбара не поднимаемся.
      const nav = row ? row.closest('nav') : null
      const scope = nav ? nav.closest('[data-slot="sidebar"]') : null
      let prev = null
      let level = nav
      while (level !== null && prev === null) {
        let candidate = level.previousElementSibling
        while (candidate !== null && candidate.getBoundingClientRect().height === 0
          && candidate.getBoundingClientRect().width === 0) candidate = candidate.previousElementSibling
        if (candidate !== null) prev = candidate
        else if (level === scope || level.parentElement === null) break
        else level = level.parentElement
      }
      const pill = [...document.querySelectorAll('button')]
        .find((node) => (node.innerText || '').trim() === 'Tasks') ?? null
      // Меряем от нижней границы КОРОБКИ соседа: с 0.2.2 список живёт в
      // прокручиваемой секции, и поднять блок в пустой padding шапки нельзя —
      // верх секции обрезал бы верхний ряд плиток.
      const aboveBottom = prev === null ? null : prev.getBoundingClientRect().bottom
      return {
        above: aboveBottom === null ? null : Math.round(root.getBoundingClientRect().top - aboveBottom),
        below: pill === null ? null : Math.round(pill.getBoundingClientRect().top - root.getBoundingClientRect().bottom),
        neighbour: prev === null ? null : (prev.getAttribute('aria-label') ?? prev.tagName),
        pill: pill !== null,
      }
    })(),
    stored: window.localStorage.getItem(${JSON.stringify(STORE_KEY)}),
  }
})()`

/** Замер зазоров между плитками: все горизонтальные зазоры обязаны совпадать. */
const GAP_STATE = `(() => {
  const grid = document.querySelector('[data-pg-root="grid"] .pg-grid')
  if (!grid) return { present: false }
  const boxes = [...grid.children].map((node) => node.getBoundingClientRect())
  const rows = new Map()
  for (const box of boxes) {
    const key = Math.round(box.top)
    if (!rows.has(key)) rows.set(key, [])
    rows.get(key).push(box)
  }
  const gaps = []
  for (const row of rows.values()) {
    row.sort((a, b) => a.left - b.left)
    for (let i = 1; i < row.length; i += 1) gaps.push(+(row[i].left - row[i - 1].right).toFixed(3))
  }
  const tracks = getComputedStyle(grid).gridTemplateColumns.split(' ').filter((part) => part.length > 0)
  return {
    present: true,
    columns: tracks.length,
    tracks,
    fractional: tracks.some((value) => !Number.isInteger(parseFloat(value))),
    gaps,
    min: gaps.length === 0 ? null : Math.min(...gaps),
    max: gaps.length === 0 ? null : Math.max(...gaps),
    children: boxes.length,
  }
})()`

/**
 * Состояние прижатия сетки: секция прокрутки не переполняется, сетка не уезжает,
 * а регион workspace'ов занимает остаток секции и скроллится своим скроллером.
 * Попытка прокрутки делается здесь же: после неё `scrollTop` обязан остаться 0.
 */
const PIN_STATE = `(() => {
  const root = document.querySelector('[data-pg-root="grid"]')
  if (!root) return { present: false }
  const nav = root.closest('nav')
  const scroller = nav ? nav.parentElement : null
  if (!scroller || !scroller.hasAttribute('data-sidebar-scrollport')) {
    return { present: false, scrollport: false }
  }
  const region = [...scroller.children].find((node) => node !== nav) ?? null
  const listScroller = region === null ? null : ([...region.querySelectorAll('*')].find((node) => {
    const style = getComputedStyle(node)
    return (style.overflowY === 'auto' || style.overflowY === 'scroll')
      && node.scrollHeight > node.clientHeight + 8
  }) ?? null)
  const gridTop = root.getBoundingClientRect().top
  scroller.scrollTop = 400
  const scrolled = scroller.scrollTop
  scroller.scrollTop = 0
  return {
    present: true,
    pinned: root.getAttribute('data-pg-pin') === 'true',
    extent: scroller.style.getPropertyValue('--pg-grid-extent'),
    overflow: scroller.scrollHeight - scroller.clientHeight,
    scrolled,
    gridMoved: Math.round(root.getBoundingClientRect().top - gridTop),
    sectionHeight: scroller.clientHeight,
    sectionBottom: Math.round(scroller.getBoundingClientRect().bottom),
    regionTop: region === null ? null : Math.round(region.getBoundingClientRect().top),
    regionHeight: region === null ? null : Math.round(region.getBoundingClientRect().height),
    regionBottom: region === null ? null : Math.round(region.getBoundingClientRect().bottom),
    regionCq: region === null ? null : getComputedStyle(region).containerType,
    gridBottom: Math.round(root.getBoundingClientRect().bottom),
    listScrollable: listScroller !== null,
    listOverflow: listScroller === null ? 0 : listScroller.scrollHeight - listScroller.clientHeight,
  }
})()`

/** Снять состояние открытой панели трея. */
const TRAY_STATE = `(() => {
  const tray = document.querySelector('[data-pg-tray]')
  if (!tray) return { open: false }
  const rect = tray.getBoundingClientRect()
  const grid = tray.querySelector('.pg-tray-grid')
  const row = document.querySelector('[data-pg-root]')?.closest('button') ?? null
  const sidebar = document.querySelector('div[data-slot="sidebar"]')
  const column = sidebar ? sidebar.closest('div[class*="sidebarCol"]') : null
  const columnRect = column ? column.getBoundingClientRect() : null
  const gridColumns = grid ? getComputedStyle(grid).gridTemplateColumns : ''
  return {
    open: true,
    visible: getComputedStyle(tray).visibility !== 'hidden',
    position: getComputedStyle(tray).position,
    left: Math.round(rect.left),
    top: Math.round(rect.top),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
    right: Math.round(rect.right),
    bottom: Math.round(rect.bottom),
    items: tray.querySelectorAll('[data-pg-tray-item]').length,
    ids: [...tray.querySelectorAll('[data-pg-tray-item]')].map((node) => node.getAttribute('data-pg-tray-item')),
    draggable: [...tray.querySelectorAll('[data-pg-tray-item]')].filter((node) => node.getAttribute('draggable') === 'true').length,
    cols: gridColumns === '' ? 0 : gridColumns.split(' ').filter((part) => part.length > 0).length,
    fractionalTracks: gridColumns === ''
      ? null
      : gridColumns.split(' ').filter((part) => part.length > 0)
        .some((value) => !Number.isInteger(parseFloat(value))),
    gridHeight: grid ? Math.round(grid.getBoundingClientRect().height) : null,
    title: tray.querySelector('.pg-tray-title')?.textContent ?? null,
    anchorBottom: row ? Math.round(row.getBoundingClientRect().bottom) : null,
    column: columnRect === null ? null : {
      left: Math.round(columnRect.left),
      width: Math.round(columnRect.width),
      height: Math.round(columnRect.height),
    },
    viewport: { width: window.innerWidth, height: window.innerHeight },
  }
})()`

try {
  await send('Runtime.enable')
  await send('Log.enable')
  await send('Page.enable')

  // Бут: ждём маркер плагина и даём поздним плагинам зарегистрироваться.
  let booted = false
  for (let i = 0; i < 150; i += 1) {
    if (await evaluate(`!!document.querySelector('[data-pg-root]')`)) {
      booted = true
      break
    }
    await pause(300)
  }
  console.log('\n— бут —')
  check('плагин смонтирован в сайдбар', booted)
  if (!booted) {
    console.log('body:', await evaluate(`document.body ? document.body.innerText.slice(0, 300) : 'нет body'`))
    throw new Error('плагин не смонтировался')
  }
  await pause(4000)

  const wide = await evaluate(STATE)
  await shot('wide.png')

  console.log('\n— сетка и скрытие нативных строк —')
  check('режим сетки', wide.mode === 'grid', wide.mode)
  check('нативные строки скрыты, видна только наша', wide.navVisible === 1,
    { children: wide.navChildren, visible: wide.navVisible })
  check('панели стали плитками', wide.tiles.length >= 1, wide.tiles.map((tile) => tile.id))
  check('все плитки отдали глиф или монограмму',
    wide.tiles.every((tile) => tile.svg > 0 || tile.monogram), wide.tiles)
  check('подпись строки списка не мешает сетке', wide.rowText === '', wide.rowText)
  check('сетка занимает ширину строки', wide.gridWidth > 150, wide.gridWidth)
  check('воздух над сеткой и под ней одинаковый',
    wide.vertical.above !== null && wide.vertical.below !== null
      && wide.vertical.above >= 2 && wide.vertical.above <= 8
      && wide.vertical.below >= 2 && wide.vertical.below <= 8
      && Math.abs(wide.vertical.above - wide.vertical.below) <= 2,
    wide.vertical)
  check('сетка отступает от краёв сайдбара примерно по 10px с каждой стороны',
    wide.sidebarBox !== null
      && Math.abs(wide.rootBox.left - wide.sidebarBox.left - 10) <= 1
      && Math.abs(wide.sidebarBox.right - wide.rootBox.right - 10) <= 1,
    { root: wide.rootBox, sidebar: wide.sidebarBox })
  check('кнопки шапки (edit, settings, трей) держат размер 26×26 без отступов',
    wide.controlBoxes.length === 3 && wide.controlBoxes.every((box) =>
      box.width === 26 && box.height === 26 && box.padding === '0px'), wide.controlBoxes)
  check('глиф в кнопках шапки не схлопнут',
    wide.controlBoxes.length === 3 && wide.controlBoxes.every((box) => box.glyphWidth >= 14),
    wide.controlBoxes.map((box) => ({ label: box.label, glyphWidth: box.glyphWidth })))

  // Глиф живёт в кадре размером с иконку. Раньше он relay-ился флекс-строкой
  // плитки напрямую, и панель, которая заполняет родителя (`width:100%`), тянула
  // на себя всю плитку: подпись сжималась до «T…», а иконка висела посреди
  // пустой коробки. Проверяем инвариант независимо от того, включены подписи.
  const glyphFrames = await evaluate(`(() => [...document.querySelectorAll('.pg-tile')].map((tile) => {
    const frame = tile.querySelector('.pg-glyph')
    const rect = frame ? frame.getBoundingClientRect() : null
    return {
      id: tile.getAttribute('data-pg-tile'),
      frame: rect === null ? null : Math.round(rect.width),
      tile: Math.round(tile.getBoundingClientRect().width),
    }
  }))()`)
  check('глиф стоит в кадре размера иконки, а не во всю плитку',
    glyphFrames.length > 0 && glyphFrames.every((row) => row.frame !== null && row.frame <= 22 && row.frame < row.tile / 2),
    glyphFrames)

  console.log('\n— подсветка наведения —')
  // Раньше свечение рисовалось на коробке строки-кнопки: она уже блока (сетка вышла
  // в её поля и поднята вверх через --pg-lift), поэтому подсветка «уезжала» вниз и
  // обрезалась по краям плиток. Штатный фон строки теперь погашен, а свечение —
  // псевдоэлемент корня по inset:0. `:hover` синтетикой не поставить, поэтому
  // коробку меряем с временно включённой прозрачностью (та же геометрия).
  const HOVER_STATE = `(() => {
    const root = document.querySelector('[data-pg-root="grid"]')
    const row = root.closest('button')
    const entry = root.closest('nav').querySelector(':scope > :has([data-pg-root="grid"])')
    const rect = root.getBoundingClientRect()
    const glow = getComputedStyle(root, '::before')
    const style = getComputedStyle(root)
    return {
      rowBackground: getComputedStyle(row).backgroundColor,
      entryBackground: entry === null ? null : getComputedStyle(entry).backgroundColor,
      glowOpacity: Number(glow.opacity),
      glowWidth: Math.round(parseFloat(glow.width)),
      glowHeight: Math.round(parseFloat(glow.height)),
      glowTop: Math.round(parseFloat(glow.top)),
      glowRadius: glow.borderRadius,
      pad: parseFloat(style.getPropertyValue('--pg-glow-pad') || '0'),
      strength: style.getPropertyValue('--pg-glow-strength').trim(),
      fill: glow.backgroundColor,
      fillAlpha: (() => {
        const text = glow.backgroundColor
        const slash = text.lastIndexOf('/')
        if (slash !== -1) return Number(text.slice(slash + 1).replace(')', '').trim())
        const legacy = text.match(/rgba?\(([^)]*)\)/)
        if (legacy === null) return null
        const parts = legacy[1].split(',').map((part) => Number(part))
        return parts.length === 4 ? parts[3] : 1
      })(),
      rootWidth: Math.round(rect.width),
      rootHeight: Math.round(rect.height),
      rowWidth: Math.round(row.getBoundingClientRect().width),
      rowHeight: Math.round(row.getBoundingClientRect().height),
    }
  })()`
  await evaluate(`(() => {
    const probe = document.createElement('style')
    probe.id = 'pg-hover-probe'
    // Вторая строка изображает штатный акцент ядра на обёртке строки (в 0.2.2
    // подсветку наведения/активности рисует именно она): без !important, как у
    // ядра, поэтому наше правило обязано её перебить.
    probe.textContent = '.pg-root::before{opacity:1 !important}'
      + 'nav:has([data-pg-root="grid"]) > :has([data-pg-root="grid"]){background-color:rgba(0,187,197,.15)}'
    document.head.appendChild(probe)
    return true
  })()`)
  await pause(300)
  await shot('hover.png')
  const hovered = await evaluate(HOVER_STATE)
  await evaluate(`document.getElementById('pg-hover-probe')?.remove()`)
  await pause(300)
  const unhovered = await evaluate(HOVER_STATE)
  check('свечение наведения: охват = блок + reach со всех сторон, а не коробка строки',
    hovered.rowBackground === 'rgba(0, 0, 0, 0)'
      && hovered.glowWidth === hovered.rootWidth + 2 * hovered.pad
      && hovered.glowHeight === hovered.rootHeight + 2 * hovered.pad
      && hovered.glowTop === -hovered.pad
      && hovered.glowRadius !== '0px'
      && hovered.strength === '1'
      && Math.abs(hovered.fillAlpha - 0.15) < 0.02,
    hovered)
  check('штатный акцент обёртки строки погашен — акцент рисуется один раз',
    hovered.entryBackground === 'rgba(0, 0, 0, 0)', hovered)
  check('без наведения свечение погашено', unhovered.glowOpacity < 0.1, unhovered)

  console.log('\n— освобождённая вертикаль —')
  // Штатная вертикаль: по 36px на строку + зазор 4px у каждой скрытой.
  const nativeHeight = (wide.navChildren - 1) * 40
  check('компактная сетка ниже штатного списка', wide.rowHeight < nativeHeight,
    { row: wide.rowHeight, native: nativeHeight })
  check('у списка workspace\'ов появилось место', wide.regionHeight >= 200, wide.regionHeight)

  console.log('\n— прижатие сетки —')
  const pin = await evaluate(PIN_STATE)
  check('прижатие включено по умолчанию', pin.present === true && pin.pinned === true, pin)
  check('секция прокрутки не переполняется: прокручивать нечего',
    pin.overflow === 0 && pin.scrolled === 0, pin)
  check('сетка не уезжает: после попытки прокрутки она на месте', pin.gridMoved === 0, pin)
  check('регион workspace\'ов начинается под сеткой и кончается на краю секции',
    pin.regionTop !== null
      && Math.abs(pin.regionTop - pin.gridBottom) <= 8
      && Math.abs(pin.regionBottom - pin.sectionBottom) <= 1,
    pin)
  check('регион забирает остаток секции',
    Math.abs(pin.regionHeight - (pin.sectionHeight - parseInt(pin.extent, 10))) <= 2, pin)
  check('отсчёт 100cqh перенесён на регион', pin.regionCq === 'size', pin)
  check('список workspace\'ов прокручивается своим скроллером',
    pin.listScrollable === true && pin.listOverflow > 8, pin)

  /** Переключить настройку прижатия через панель настроек. */
  const togglePin = async () => {
    await evaluate(`document.querySelector('[aria-label="Grid settings"], [aria-label="Настройки сетки"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
    await pause(350)
    const applied = await evaluate(`(() => {
      const modal = document.querySelector('.pg-modal')
      if (!modal) return false
      const target = [...modal.querySelectorAll('[role="switch"]')].find((node) => {
        const row = node.closest('.pg-row')
        const text = (row ? row.textContent : '') || node.getAttribute('aria-label') || ''
        return text.includes('Keep the grid in place') || text.includes('Не прокручивать сетку')
      })
      if (!target) return false
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
      return true
    })()`)
    await pause(400)
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await pause(350)
    return applied
  }
  const unpinApplied = await togglePin()
  const unpinned = await evaluate(PIN_STATE)
  check('выключение настройки возвращает штатную прокрутку ядра',
    unpinApplied === true && unpinned.pinned === false
      && unpinned.overflow > 0
      && unpinned.extent === ''
      && unpinned.regionCq !== 'size',
    { unpinApplied, unpinned })

  // Подъём блока не должен зависеть от scrollTop секции. Сосед выше (строка
  // New Session) стоит ВНЕ прокрутки, поэтому замер на прокрученной секции
  // раньше давал отрицательный подъём на величину scrollTop: сетка опускалась
  // на сотни пикселей, и над ней оставалась пустота. Ловится это не глазами,
  // а сравнением подъёма до и после прокрутки + пересчёта по `resize`.
  const scrollLift = await evaluate(`(() => {
    const port = document.querySelector('[data-sidebar-scrollport]')
    const root = document.querySelector('[data-pg-root="grid"]')
    if (!port || !root) return { ok: false }
    const before = root.style.getPropertyValue('--pg-lift')
    port.scrollTop = port.scrollHeight
    const scrolled = port.scrollTop
    window.dispatchEvent(new Event('resize'))
    return {
      ok: true,
      before,
      after: root.style.getPropertyValue('--pg-lift'),
      scrolled,
      marginTop: getComputedStyle(root).marginTop,
    }
  })()`)
  await pause(300)
  check('замер на прокрученной секции не уводит сетку вниз',
    scrollLift.ok === true
      && scrollLift.scrolled > 0
      && Math.abs(parseFloat(scrollLift.after) - parseFloat(scrollLift.before)) <= 1
      && Math.abs(parseFloat(scrollLift.after)) <= 32,
    scrollLift)
  await evaluate(`(() => { const port = document.querySelector('[data-sidebar-scrollport]'); if (port) port.scrollTop = 0; return true })()`)
  await pause(200)
  const repinApplied = await togglePin()
  const repinned = await evaluate(PIN_STATE)
  check('включение настройки снова прижимает сетку',
    repinApplied === true && repinned.pinned === true && repinned.overflow === 0,
    { repinApplied, repinned })

  console.log('\n— зазоры между плитками одинаковые —')
  /** Поставить число колонок через панель настроек и прочитать зазоры. */
  const withColumns = async (value) => {
    await evaluate(`document.querySelector('[aria-label="Grid settings"], [aria-label="Настройки сетки"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
    await pause(350)
    const applied = await evaluate(`(() => {
      const modal = document.querySelector('.pg-modal')
      const input = modal ? modal.querySelector('.pg-input') : null
      if (!input) return false
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(input, '${value}')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()`)
    await pause(350)
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await pause(350)
    return { applied, state: await evaluate(GAP_STATE) }
  }
  for (const value of [2, 3, 4]) {
    const result = await withColumns(value)
    check(`${value} колонки: зазоры одинаковые, траки целые`,
      result.applied === true && result.state.present === true
        && result.state.columns === value
        && result.state.fractional === false
        && Math.abs(result.state.max - result.state.min) < 0.001,
      result.state)
  }
  const restoredColumns = await withColumns(2)
  check('зазоры: раскладка возвращена к двум колонкам',
    restoredColumns.state.present === true && restoredColumns.state.columns === 2,
    restoredColumns.state)

  // Главная причина «неровных» зазоров — дробная ширина контейнера: при
  // `minmax(0,1fr)` траки становятся дробными (113.2px), и Chromium щёлкает
  // границы плиток по-разному. Ширина строки здесь намеренно дробная.
  await evaluate(`(() => {
    const root = document.querySelector('[data-pg-root="grid"]')
    root.style.width = 'calc(100% + 24.4px)'
    return true
  })()`)
  await pause(450)
  const fractionalBox = await evaluate(GAP_STATE)
  await evaluate(`(() => {
    const root = document.querySelector('[data-pg-root="grid"]')
    root.style.width = ''
    return true
  })()`)
  await pause(350)
  await shot('gaps.png')
  check('дробная ширина контейнера: траки всё равно целые',
    fractionalBox.present === true && fractionalBox.fractional === false
      && Math.abs(fractionalBox.max - fractionalBox.min) < 0.001,
    fractionalBox)

  console.log('\n— трей: кнопка и панель поверх сайдбара —')
  // Штатная ёмкость 2×5 = 10 слотов; всё, что сверх, должно уехать в трей.
  check('счётчик трея равен числу не поместившихся панелей',
    wide.trayToggle === true && wide.trayCount === wide.panels - wide.tiles.length,
    { toggle: wide.trayToggle, count: wide.trayCount, panels: wide.panels, tiles: wide.tiles.length })
  const openTray = (label) => evaluate(`document.querySelector('[data-pg-tray-toggle]')
    ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  const closeTray = () => evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await openTray()
  await pause(450)
  const traySmall = await evaluate(TRAY_STATE)
  await shot('tray-small.png')
  check('кнопка открыла панель трея', traySmall.open === true && traySmall.visible === true, traySmall)
  check('трей — fixed-панель в границах сайдбара',
    traySmall.position === 'fixed' && traySmall.column !== null
      && traySmall.left >= traySmall.column.left
      && traySmall.right <= traySmall.column.left + traySmall.column.width,
    { tray: { left: traySmall.left, right: traySmall.right }, column: traySmall.column })
  check('трей встаёт под своей строкой и не уезжает за край окна',
    traySmall.top >= traySmall.anchorBottom && traySmall.bottom <= traySmall.viewport.height,
    { top: traySmall.top, anchorBottom: traySmall.anchorBottom, bottom: traySmall.bottom })
  check('трей не закрывает сайдбар целиком',
    traySmall.column !== null && traySmall.height < traySmall.column.height - 40,
    { height: traySmall.height, column: traySmall.column })
  check('в трее ровно один элемент и своя сетка в 4 колонки',
    traySmall.items === wide.trayCount && traySmall.cols === 4 && traySmall.title !== '',
    { items: traySmall.items, cols: traySmall.cols, title: traySmall.title })
  await closeTray()
  await pause(350)
  check('Escape закрывает трей', (await evaluate(`!document.querySelector('[data-pg-tray]')`)) === true)

  console.log('\n— трей живёт, пока открыта панель плагина —')
  const PANEL_STATE = `(() => ({
    tray: !!document.querySelector('[data-pg-tray]'),
    activeTile: [...document.querySelectorAll('[data-pg-tile][data-pg-active="true"]')]
      .map((node) => node.getAttribute('data-pg-tile')),
    activeTray: [...document.querySelectorAll('[data-pg-tray-item][data-pg-active="true"]')]
      .map((node) => node.getAttribute('data-pg-tray-item')),
  }))()`
  const clickActiveTile = `(() => {
    const tile = document.querySelector('[data-pg-tile]')
    const id = tile ? tile.getAttribute('data-pg-tile') : null
    tile?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return id
  })()`
  const clickActiveTileAgain = `(() => {
    const tile = document.querySelector('[data-pg-tile][data-pg-active="true"]')
    const id = tile ? tile.getAttribute('data-pg-tile') : null
    tile?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return id
  })()`
  const clickTrayItemOnce = `(() => {
    const item = document.querySelector('[data-pg-tray-item]')
    const id = item ? item.getAttribute('data-pg-tray-item') : null
    item?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return id
  })()`

  // Панель, открытая из сетки: трей не должен закрываться выбором панели.
  await evaluate(`document.querySelector('[data-pg-tray-toggle]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  const openedFromGrid = await evaluate(clickActiveTile)
  await pause(500)
  const gridPanelState = await evaluate(PANEL_STATE)
  check('трей остаётся открытым, пока открыта панель из сетки',
    gridPanelState.tray === true && gridPanelState.activeTile.length === 1,
    { opened: openedFromGrid, ...gridPanelState })
  await evaluate(clickActiveTileAgain)
  await pause(500)
  const gridPanelClosed = await evaluate(PANEL_STATE)
  check('выход из панели (плитка) закрывает трей',
    gridPanelClosed.tray === false && gridPanelClosed.activeTile.length === 0,
    gridPanelClosed)

  // Панель, открытая из трея: трей живёт, клик внутри панели его не гасит,
  // а выход из панели — закрывает.
  await evaluate(`document.querySelector('[data-pg-tray-toggle]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  const openedFromTray = await evaluate(clickTrayItemOnce)
  await pause(500)
  const trayPanelState = await evaluate(PANEL_STATE)
  check('трей остаётся открытым, пока открыта панель из трея',
    trayPanelState.tray === true && trayPanelState.activeTray.length === 1,
    { opened: openedFromTray, ...trayPanelState })
  await evaluate(`(() => {
    const main = document.querySelector('[data-slot="main"]')
    if (!main) return false
    main.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, view: window }))
    main.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return true
  })()`)
  await pause(400)
  const afterPanelClick = await evaluate(PANEL_STATE)
  check('клик внутри панели не закрывает трей', afterPanelClick.tray === true, afterPanelClick)
  await evaluate(clickTrayItemOnce)
  await pause(500)
  const afterPanelExit = await evaluate(PANEL_STATE)
  check('выход из панели (трей) закрывает трей',
    afterPanelExit.tray === false && afterPanelExit.activeTray.length === 0
      && afterPanelExit.activeTile.length === 0,
    afterPanelExit)

  console.log('\n— edit-режим, resize, drag & drop —')
  await evaluate(`document.querySelector('[aria-label="Edit layout"], [aria-label="Редактировать раскладку"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  const edit = await evaluate(`(() => {
    const root = document.querySelector('[data-pg-root="grid"]')
    return {
      editing: root.getAttribute('data-pg-editing'),
      handles: root.querySelectorAll('.pg-handle').length,
      draggable: [...root.querySelectorAll('[data-pg-tile]')].filter((node) => node.getAttribute('draggable') === 'true').length,
      empties: root.querySelectorAll('[data-pg-empty]').length,
      slots: root.querySelectorAll('.pg-tile').length,
    }
  })()`)
  await shot('edit.png')
  check('edit-режим включён', edit.editing === 'true')
  check('ручки размера на месте', edit.handles === 2, edit.handles)
  check('все плитки перетаскиваемы', edit.draggable === wide.tiles.length, edit)

  const before = wide.tiles.map((tile) => tile.id)
  const dnd = await evaluate(`(() => {
    const tiles = [...document.querySelectorAll('[data-pg-tile]')]
    const cells = [...document.querySelectorAll('.pg-tile')]
    if (tiles.length < 2) return 'мало плиток'
    const dt = new DataTransfer()
    tiles[0].dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }))
    return tiles[0].getAttribute('data-pg-tile')
  })()`)
  await pause(300)
  await evaluate(`(() => {
    const cells = [...document.querySelectorAll('.pg-tile')]
    const dt = new DataTransfer()
    cells[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
    cells[1].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
    return true
  })()`)
  await pause(500)
  const afterDnd = await evaluate(STATE)
  await shot('after-dnd.png')
  const after = afterDnd.tiles.map((tile) => tile.id)
  check('drag & drop поменял плитки местами',
    after[0] === before[1] && after[1] === before[0], { before: before.slice(0, 2), after: after.slice(0, 2) })
  check('раскладка сохранена в localStorage', typeof afterDnd.stored === 'string' && afterDnd.stored.includes(before[0]),
    afterDnd.stored)
  // Полнота канаваса не зависит от числа установленных панелей: сверяем число
  // нарисованных слотов с размерами раскладки, а не «пустых в edit > пустых в покое».
  let canvas = null
  try {
    canvas = afterDnd.stored ? JSON.parse(afterDnd.stored) : null
  } catch (error) { /* нечитаемая раскладка — проверка ниже провалится с деталью */ }
  const idleSlots = wide.empties + wide.tiles.length
  check('в edit-режиме виден полный канавас',
    canvas !== null && edit.slots === canvas.cols * canvas.rows && idleSlots <= edit.slots,
    { editSlots: edit.slots, idleSlots, canvas: canvas && { cols: canvas.cols, rows: canvas.rows } })

  console.log('\n— панель настроек —')
  await evaluate(`document.querySelector('[aria-label="Grid settings"], [aria-label="Настройки сетки"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(500)
  const dialog = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    if (!modal) return { open: false }
    return {
      open: true,
      inputs: modal.querySelectorAll('.pg-input').length,
      switches: modal.querySelectorAll('[role="switch"]').length,
      selects: modal.querySelectorAll('.pg-select').length,
      title: modal.querySelector('.pg-modal-title')?.textContent ?? null,
    }
  })()`)
  // Скриншот для доков: только модалка, без тостов харнесса и в двойном масштабе.
  await evaluate(`(() => {
    [...document.querySelectorAll('button')].forEach((node) => {
      if (/Dismiss/i.test(node.textContent ?? '')) node.click()
    })
    return true
  })()`)
  await pause(300)
  const modalClip = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    if (!modal) return null
    const rect = modal.getBoundingClientRect()
    return { x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) }
  })()`)
  if (modalClip !== null) {
    const png = await send('Page.captureScreenshot', { format: 'png', clip: { ...modalClip, scale: 2 } })
    writeFileSync(join(OUT, 'settings-modal.png'), Buffer.from(png.data, 'base64'))
  }
  await shot('settings.png')
  check('панель настроек открылась', dialog.open === true)
  check('семнадцать числовых настроек', dialog.inputs === 17, dialog.inputs)
  check('шесть переключателей', dialog.switches === 6, dialog.switches)

  // Выравнивание: два ряда по три сегмента. Проверяем не разметку, а то, что
  // клик меняет реальную CSS-функцию плитки, попадает в раскладку и что центр
  // возвращает прежнюю геометрию.
  const segInit = await evaluate(`(() => {
    const tile = getComputedStyle(document.querySelector('.pg-tile'))
    return {
      x: [...document.querySelectorAll('[data-pg-seg="align-x"]')].map((node) => node.getAttribute('data-pg-value')),
      y: [...document.querySelectorAll('[data-pg-seg="align-y"]')].map((node) => node.getAttribute('data-pg-value')),
      on: [...document.querySelectorAll('[data-pg-seg][data-pg-on="true"]')]
        .map((node) => node.getAttribute('data-pg-seg') + ':' + node.getAttribute('data-pg-value')),
      justify: tile.justifyContent,
      align: tile.alignItems,
    }
  })()`)
  check('выравнивание: две оси по три значения',
    segInit.x.join() === 'left,center,right' && segInit.y.join() === 'top,center,bottom',
    { x: segInit.x, y: segInit.y })
  check('по умолчанию выбран центр по обеим осям',
    segInit.on.includes('align-x:center') && segInit.on.includes('align-y:center')
      && segInit.justify === 'center' && segInit.align === 'center', segInit)

  // Сегмент не кнопка: клик по нему должен дойти до обработчика React.
  await evaluate(`(() => {
    for (const [axis, value] of [['align-x', 'right'], ['align-y', 'top']]) {
      const node = document.querySelector('[data-pg-seg="' + axis + '"][data-pg-value="' + value + '"]')
      if (node) node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    }
    return true
  })()`)
  await pause(300)
  const segMoved = await evaluate(`(() => {
    const tile = getComputedStyle(document.querySelector('.pg-tile'))
    const stored = JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)}) || '{}')
    return { justify: tile.justifyContent, align: tile.alignItems, alignX: stored.alignX, alignY: stored.alignY }
  })()`)
  // Chrome сериализует legacy-ключи `flex-start/flex-end` как `flow-start/flow-end`,
  // другие сборки — как есть: сверяем семейство, а не точную строку.
  check('сегменты двигают содержимое: справа и сверху',
    /^(flex|flow)-end$/.test(segMoved.justify) && /^(flex|flow)-start$/.test(segMoved.align), segMoved)
  check('выравнивание записано в раскладку',
    segMoved.alignX === 'right' && segMoved.alignY === 'top', segMoved)

  await evaluate(`(() => {
    for (const axis of ['align-x', 'align-y']) {
      const node = document.querySelector('[data-pg-seg="' + axis + '"][data-pg-value="center"]')
      if (node) node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    }
    return true
  })()`)
  await pause(300)
  const segBack = await evaluate(`(() => {
    const tile = getComputedStyle(document.querySelector('.pg-tile'))
    return { justify: tile.justifyContent, align: tile.alignItems }
  })()`)
  check('центр возвращает прежнюю геометрию',
    segBack.justify === 'center' && segBack.align === 'center', segBack)

  // Перенос подписей. Тумблер меняет не разметку, а реальный формат текста:
  // однострочное многоточие становится многострочным clamp'ом, и число строк
  // берётся из высоты ряда — в 34px влезает две.
  const wrapOff = await evaluate(`!!document.querySelector('[data-pg-wrap="true"]')`)
  check('перенос подписей по умолчанию выключен', wrapOff === false, wrapOff)

  await evaluate(`(() => {
    const clickSwitch = (name) => {
      const knob = document.querySelector('[data-pg-switch="' + name + '"] .pg-switch')
      if (knob) knob.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
      return knob !== null
    }
    const labelsOn = clickSwitch('labels')
    const wrapOn = clickSwitch('wrapLabels')
    return { labelsOn, wrapOn }
  })()`)
  await pause(400)
  const wrapped = await evaluate(`(() => {
    const root = document.querySelector('[data-pg-root="grid"]')
    const label = document.querySelector('.pg-tile .pg-tile-text')
    if (!root || !label) return { ok: false, hasLabel: label !== null }
    const style = getComputedStyle(label)
    return {
      ok: true,
      attr: root.getAttribute('data-pg-wrap'),
      whiteSpace: style.whiteSpace,
      clamp: style.webkitLineClamp,
      height: Math.round(label.getBoundingClientRect().height),
      lines: getComputedStyle(document.querySelector('.pg-grid')).getPropertyValue('--pg-label-lines').trim(),
      stored: JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)}) || '{}').wrapLabels,
    }
  })()`)
  check('переключатель включает гейт переноса', wrapped.ok && wrapped.attr === 'true', wrapped)
  check('подпись получает право переноситься', wrapped.whiteSpace === 'normal', wrapped)
  check('число строк берётся из высоты ряда', wrapped.lines === '2' && wrapped.clamp === '2', wrapped)
  check('длинная подпись реально занимает две строки',
    wrapped.height > 20 && wrapped.height <= 34, wrapped)
  check('перенос записан в раскладку', wrapped.stored === true, wrapped)

  await evaluate(`(() => {
    const clickSwitch = (name) => {
      const knob = document.querySelector('[data-pg-switch="' + name + '"] .pg-switch')
      if (knob) knob.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    }
    clickSwitch('wrapLabels')
    clickSwitch('labels')
  })()`)
  await pause(300)
  check('выключение возвращает однострочное многоточие',
    (await evaluate(`!!document.querySelector('[data-pg-wrap="true"]')`)) === false)

  // Кегль подписи и размер иконки — два отдельных числа, а замочек связывает
  // именно ИЗМЕНЕНИЯ: +1 к тексту даёт +1 к иконке, и разница сохраняется.
  const setNumber = async (name, value) => {
    const applied = await evaluate(`(() => {
      const input = document.querySelector('[data-pg-number="${name}"] .pg-input')
      if (!input) return false
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(input, '${value}')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()`)
    await pause(300)
    return applied
  }
  const toggleSwitch = async (name) => {
    await evaluate(`(() => {
      const knob = document.querySelector('[data-pg-switch="${name}"] .pg-switch')
      if (knob) knob.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
      return true
    })()`)
    await pause(250)
  }
  const sizeState = () => evaluate(`(() => {
    const tile = document.querySelector('.pg-tile')
    const label = tile ? tile.querySelector('.pg-tile-text') : null
    const frame = tile ? tile.querySelector('.pg-glyph') : null
    const stored = JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)}) || '{}')
    return {
      font: label ? parseFloat(getComputedStyle(label).fontSize) : null,
      glyph: frame ? Math.round(frame.getBoundingClientRect().width) : null,
      labelFont: stored.labelFont,
      glyphSize: stored.glyphSize,
      lock: stored.lockSizes,
    }
  })()`)

  // Подписи выключены предыдущей проверкой — включаем, иначе кегль не измерить.
  await toggleSwitch('labels')
  const sizeApplied = await setNumber('labelFont', 13)
  await setNumber('glyphSize', 20)
  const sized = await sizeState()
  check('кегль подписи применяется к тексту', sizeApplied === true && sized.font === 13, sized)
  check('размер иконки меняется отдельно от текста',
    sized.glyph === 20 && sized.labelFont === 13, sized)

  await toggleSwitch('lockSizes')
  await setNumber('labelFont', 14) // +1 к тексту
  const locked = await sizeState()
  check('замочек двигает размеры на одну и ту же величину',
    locked.lock === true && locked.labelFont === 14 && locked.glyphSize === 21, locked)
  check('иконка на экране выросла вместе с числом', locked.glyph === 21, locked)

  // Вернуть дефолты и выключить замочек.
  await toggleSwitch('lockSizes')
  await setNumber('labelFont', 11)
  await setNumber('glyphSize', 16)
  await toggleSwitch('labels')
  const restoredSizes = await sizeState()
  check('размеры возвращаются к дефолту',
    restoredSizes.labelFont === 11 && restoredSizes.glyphSize === 16 && restoredSizes.lock === false,
    restoredSizes)
  check('размещение по каждой панели', dialog.selects === wide.panels,
    { selects: dialog.selects, panels: wide.panels })

  const geometry = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    if (!modal) return { open: false }
    const body = modal.querySelector('.pg-modal-body')
    const sections = [...modal.querySelectorAll('.pg-section')]
    const traySection = sections.find((node) => {
      const head = node.querySelector('.pg-section-head')
      return head !== null && /Tray|Трей|收纳栏/.test(head.textContent ?? '')
    }) ?? null
    const rect = modal.getBoundingClientRect()
    return {
      open: true,
      height: Math.round(rect.height),
      viewport: window.innerHeight,
      scroll: body ? { content: body.scrollHeight, box: body.clientHeight } : null,
      traySection: traySection !== null,
      trayInputs: traySection ? traySection.querySelectorAll('.pg-input').length : 0,
    }
  })()`)
  check('категория «Трей» со своими четырьмя размерами',
    geometry.traySection === true && geometry.trayInputs === 4, geometry)
  check('модалка влезает в окно, тело прокручивается',
    geometry.height <= geometry.viewport && geometry.scroll !== null,
    { height: geometry.height, viewport: geometry.viewport, scroll: geometry.scroll })

  console.log('\n— панель настроек: группы —')
  const groups = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    if (!modal) return { open: false }
    const nodes = [...modal.querySelectorAll('.pg-section')]
    return {
      open: true,
      keys: nodes.map((node) => node.getAttribute('data-pg-section')),
      expanded: nodes.map((node) => node.querySelector('.pg-section-head')?.getAttribute('aria-expanded') ?? null),
      sums: nodes.map((node) => node.querySelector('.pg-section-sum')?.textContent ?? ''),
      bodies: nodes.map((node) => {
        const body = node.querySelector('.pg-section-body')
        return body ? Math.round(body.getBoundingClientRect().height) : 0
      }),
    }
  })()`)
  check('шесть групп: сетка, отступы, колонка управления, свечение, трей, размещение',
    groups.open === true
      && JSON.stringify(groups.keys) === JSON.stringify(['grid', 'spacing', 'controls', 'glow', 'tray', 'placement']),
    groups.keys)
  check('каждая голова — кнопка со своим aria-expanded',
    groups.expanded.length === 6 && groups.expanded.every((value) => value === 'true' || value === 'false'),
    groups.expanded)
  check('у каждой группы есть сводка значений',
    groups.sums.length === 6 && groups.sums.every((value) => value.length > 0), groups.sums)
  check('по умолчанию открыты сетка и размещение, остальные свёрнуты',
    groups.bodies[0] > 0 && groups.bodies[1] === 0 && groups.bodies[2] === 0
      && groups.bodies[3] === 0 && groups.bodies[4] === 0 && groups.bodies[5] > 0,
    groups.bodies)

  const toggled = await evaluate(`(() => {
    const head = document.querySelector('[data-pg-section="glow"] .pg-section-head')
    if (!head) return { ok: false }
    const before = head.getAttribute('aria-expanded')
    head.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return { ok: true, before }
  })()`)
  await pause(350)
  const expanded = await evaluate(`(() => {
    const section = document.querySelector('[data-pg-section="glow"]')
    if (!section) return { ok: false }
    const body = section.querySelector('.pg-section-body')
    return {
      ok: true,
      expanded: section.querySelector('.pg-section-head')?.getAttribute('aria-expanded'),
      height: body ? Math.round(body.getBoundingClientRect().height) : 0,
      stored: localStorage.getItem(${JSON.stringify(UI_KEY)}),
    }
  })()`)
  check('клик по голове раскрывает группу',
    toggled.ok === true && toggled.before === 'false' && expanded.expanded === 'true' && expanded.height > 0,
    { before: toggled.before, after: expanded.expanded, height: expanded.height })
  check('раскрытие записано в отдельный UI-ключ',
    typeof expanded.stored === 'string' && expanded.stored.includes('"glow":true'), expanded.stored)

  const preset = await evaluate(`(() => {
    const chips = [...document.querySelectorAll('.pg-modal .pg-chip')]
    const chip = document.querySelector('[data-pg-preset="strong"]')
    if (!chip) return { ok: false, chips: chips.length }
    chip.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return { ok: true, chips: chips.length }
  })()`)
  await pause(400)
  const presetState = await evaluate(`(() => {
    const root = document.querySelector('[data-pg-root]')
    const chips = [...document.querySelectorAll('[data-pg-preset]')].map((node) => ({
      id: node.getAttribute('data-pg-preset'),
      on: node.getAttribute('data-pg-on') === 'true',
    }))
    return {
      pad: root ? getComputedStyle(root).getPropertyValue('--pg-glow-pad').trim() : null,
      strength: root ? getComputedStyle(root).getPropertyValue('--pg-glow-strength').trim() : null,
      chips,
      stored: localStorage.getItem(${JSON.stringify(STORE_KEY)}),
    }
  })()`)
  check('«Свечение» — четыре пресета', preset.ok === true && preset.chips === 4, preset)
  check('пресет «Ярко» ставит охват 10px и яркость 250%',
    presetState.pad === '10px' && presetState.strength === '2.5',
    { pad: presetState.pad, strength: presetState.strength })
  check('подсвечен ровно выбранный пресет',
    presetState.chips.filter((chip) => chip.on).map((chip) => chip.id).join(',') === 'strong',
    presetState.chips)
  check('пресет ушёл в раскладку',
    typeof presetState.stored === 'string'
      && presetState.stored.includes('"glowPad":10') && presetState.stored.includes('"glowStrength":250'),
    presetState.stored)

  // Вернуть дефолтный пресет и свернуть группу: дальнейшие проверки рассчитывают на 6px/100%.
  const restoredGlow = await evaluate(`(() => {
    const chip = document.querySelector('[data-pg-preset="standard"]')
    if (!chip) return { ok: false }
    chip.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return { ok: true }
  })()`)
  await pause(350)
  const collapsed = await evaluate(`(() => {
    const head = document.querySelector('[data-pg-section="glow"] .pg-section-head')
    if (!head) return { ok: false }
    head.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    const body = document.querySelector('[data-pg-section="glow"] .pg-section-body')
    return { ok: true, height: body ? Math.round(body.getBoundingClientRect().height) : -1 }
  })()`)
  await pause(300)
  const collapsedAfter = await evaluate(`(() => {
    const body = document.querySelector('[data-pg-section="glow"] .pg-section-body')
    return {
      height: body ? Math.round(body.getBoundingClientRect().height) : -1,
      hidden: body ? body.hasAttribute('hidden') : null,
      pad: getComputedStyle(document.querySelector('[data-pg-root]')).getPropertyValue('--pg-glow-pad').trim(),
    }
  })()`)
  check('повторный клик сворачивает группу обратно',
    restoredGlow.ok === true && collapsedAfter.hidden === true && collapsedAfter.height === 0,
    { hidden: collapsedAfter.hidden, height: collapsedAfter.height, first: collapsed })
  check('дефолтный пресет вернул охват 6px', collapsedAfter.pad === '6px', collapsedAfter.pad)

  console.log('\n— трей: наполненность и своя сетка —')
  // Сжимаем сетку до 1×1 — в трей уезжает всё, кроме одной панели, и высота
  // панели трея обязана вырасти вслед за содержимым.
  const squeezed = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    const inputs = modal ? [...modal.querySelectorAll('.pg-input')] : []
    if (inputs.length < 8) return { ok: false, count: inputs.length }
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(inputs[0], '1')
    inputs[0].dispatchEvent(new Event('input', { bubbles: true }))
    setter.call(inputs[1], '1')
    inputs[1].dispatchEvent(new Event('input', { bubbles: true }))
    return { ok: true }
  })()`)
  await pause(500)
  // Настройки закрываем Escape-ом, edit-режим гасим: трей проверяем в обычном
  // виде — и скриншот в docs/tray.png снимается уже без канаваса и ручек.
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await pause(300)
  await evaluate(`document.querySelector('[aria-label="Finish editing"], [aria-label="Завершить редактирование"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(350)
  const narrow = await evaluate(STATE)
  await shot('narrow-grid.png')
  check('сетка сжалась до одного слота, остальные панели — в трее',
    squeezed.ok === true && narrow.tiles.length === 1 && narrow.trayCount === wide.panels - 1,
    { squeezed, tiles: narrow.tiles.length, trayCount: narrow.trayCount, panels: wide.panels })

  await openTray()
  await pause(450)
  const trayBig = await evaluate(TRAY_STATE)
  await shot('tray.png')
  check('в трее все не поместившиеся панели',
    trayBig.open === true && trayBig.items === narrow.trayCount && trayBig.ids.length === trayBig.items,
    { items: trayBig.items, count: narrow.trayCount, ids: trayBig.ids })
  const trayRowsBig = Math.ceil(trayBig.items / 4)
  check('свой grid трея: 4 колонки целыми траками, ряды по содержимому',
    trayBig.cols === 4 && trayBig.fractionalTracks === false
      && trayBig.gridHeight === trayRowsBig * 30 + (trayRowsBig - 1) * 4,
    { cols: trayBig.cols, fractional: trayBig.fractionalTracks, gridHeight: trayBig.gridHeight, rows: trayRowsBig })
  check('высота трея выросла вслед за наполненностью',
    traySmall.open === true && trayBig.height > traySmall.height,
    { small: traySmall.height, big: trayBig.height })
  check('трей по-прежнему не закрывает сайдбар целиком',
    trayBig.column !== null && trayBig.height < trayBig.column.height,
    { height: trayBig.height, column: trayBig.column })

  // Отступы сверху и снизу: два числа в настройках, оба становятся реальным
  // воздухом вокруг блока (верхний считается от нижней видимой границы соседа).
  await evaluate(`document.querySelector('[aria-label="Grid settings"], [aria-label="Настройки сетки"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  // Поля ищутся по `data-pg-number`, а не по порядку: с появлением кегля и
  // размера иконки четвёртое поле перестало быть «верхним отступом».
  const insetsApplied = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    if (!modal) return { ok: false, count: 0 }
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    const values = { insetTop: 18, insetBottom: 22, glowPad: 4, glowStrength: 60 }
    let count = 0
    for (const [name, value] of Object.entries(values)) {
      const input = modal.querySelector('[data-pg-number="' + name + '"] .pg-input')
      if (!input) continue
      setter.call(input, String(value))
      input.dispatchEvent(new Event('input', { bubbles: true }))
      count += 1
    }
    return { ok: count === 4, count }
  })()`)
  await pause(500)
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await pause(400)
  const insetGaps = await evaluate(STATE)
  const insetStored = await evaluate(`window.localStorage.getItem(${JSON.stringify(STORE_KEY)})`)
  await shot('insets.png')
  // Верхний зазор мерится от коробки соседа сверху, поэтому 18 достижимы и как
  // подъём, и как опускание (список панелей уступает место секции прокрутки).
  // Допуск ±1px — округление дробных коробок ядра.
  check('настройка отступов: 18 сверху и 22 снизу становятся реальными зазорами',
    insetsApplied.ok === true
      && Math.abs(insetGaps.vertical.above - 18) <= 1
      && Math.abs(insetGaps.vertical.below - 22) <= 1,
    { applied: insetsApplied, vertical: insetGaps.vertical })
  check('отступы сохранены в раскладке',
    typeof insetStored === 'string' && insetStored.includes('"insetTop":18')
      && insetStored.includes('"insetBottom":22'), insetStored)

  // Зазоры колонки управления: между кнопками, до сетки слева и до стенки
  // справа. Проверяется реальная геометрия, а не запись в раскладке: правое
  // поле колонки сужает сетку, поэтому вместе с зазорами сверяется и её ширина.
  const ctrlBefore = await evaluate(`(() => {
    const root = document.querySelector('[data-pg-root="grid"]')
    const grid = document.querySelector('.pg-grid')
    const controls = document.querySelector('.pg-controls')
    if (!root || !grid || !controls) return { ok: false }
    return {
      ok: true,
      main: Math.round(grid.getBoundingClientRect().width),
      left: Math.round(controls.getBoundingClientRect().left - grid.getBoundingClientRect().right),
      right: Math.round(root.getBoundingClientRect().right - controls.getBoundingClientRect().right),
    }
  })()`)
  await evaluate(`document.querySelector('[aria-label="Grid settings"], [aria-label="Настройки сетки"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  const ctrlApplied = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    if (!modal) return { ok: false, count: 0 }
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    const values = { ctrlGap: 9, ctrlGapLeft: 14, ctrlGapRight: 12 }
    let count = 0
    for (const [name, value] of Object.entries(values)) {
      const input = modal.querySelector('[data-pg-number="' + name + '"] .pg-input')
      if (!input) continue
      setter.call(input, String(value))
      input.dispatchEvent(new Event('input', { bubbles: true }))
      count += 1
    }
    return { ok: count === 3, count }
  })()`)
  await pause(400)
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await pause(350)
  const ctrlGaps = await evaluate(`(() => {
    const root = document.querySelector('[data-pg-root="grid"]')
    const grid = document.querySelector('.pg-grid')
    const controls = document.querySelector('.pg-controls')
    if (!root || !grid || !controls) return { ok: false }
    const buttons = [...controls.querySelectorAll(':scope > .pg-btn')]
    const rootRect = root.getBoundingClientRect()
    const gridRect = grid.getBoundingClientRect()
    const controlsRect = controls.getBoundingClientRect()
    return {
      ok: buttons.length >= 2,
      left: Math.round(controlsRect.left - gridRect.right),
      right: Math.round(rootRect.right - controlsRect.right),
      between: buttons.length >= 2
        ? Math.round(buttons[1].getBoundingClientRect().top - buttons[0].getBoundingClientRect().bottom)
        : null,
      main: Math.round(gridRect.width),
      stored: window.localStorage.getItem(${JSON.stringify(STORE_KEY)}),
    }
  })()`)
  await shot('control-gaps.png')
  // Допуск по левому зазору — до 2px: остаток от целых траков остаётся внутри
  // элемента сетки у правого края.
  check('настройка колонки: три зазора становятся реальной геометрией',
    ctrlApplied.ok === true && ctrlGaps.ok === true
      && Math.abs(ctrlGaps.left - 14) <= 2
      && Math.abs(ctrlGaps.right - 12) <= 1
      && ctrlGaps.between === 9,
    { applied: ctrlApplied, gaps: ctrlGaps })
  // Сетка сужается ровно на прибавку обоих горизонтальных зазоров: правое поле
  // колонки отнимает место у неё, а не выходит за стенку сайдбара.
  const shrinkExpected = (14 - ctrlBefore.left) + (12 - ctrlBefore.right)
  check('правое поле колонки сужает сетку, а не вылезает за стенку',
    ctrlBefore.ok === true && ctrlGaps.main < ctrlBefore.main
      && Math.abs((ctrlBefore.main - ctrlGaps.main) - shrinkExpected) <= 2,
    { before: ctrlBefore, after: ctrlGaps, expected: shrinkExpected })
  check('зазоры колонки сохранены в раскладке',
    typeof ctrlGaps.stored === 'string' && ctrlGaps.stored.includes('"ctrlGap":9')
      && ctrlGaps.stored.includes('"ctrlGapLeft":14')
      && ctrlGaps.stored.includes('"ctrlGapRight":12'), ctrlGaps.stored)

  // Вернуть дефолты: дальше по сценарию геометрия сетки ожидается прежней.
  await evaluate(`document.querySelector('[aria-label="Grid settings"], [aria-label="Настройки сетки"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  const ctrlRestored = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    if (!modal) return { ok: false }
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    const values = { ctrlGap: 4, ctrlGapLeft: 6, ctrlGapRight: 0 }
    for (const [name, value] of Object.entries(values)) {
      const input = modal.querySelector('[data-pg-number="' + name + '"] .pg-input')
      if (!input) continue
      setter.call(input, String(value))
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    return { ok: true }
  })()`)
  await pause(400)
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await pause(350)
  const ctrlBack = await evaluate(`(() => {
    const root = document.querySelector('[data-pg-root="grid"]')
    const grid = document.querySelector('.pg-grid')
    const controls = document.querySelector('.pg-controls')
    if (!root || !grid || !controls) return { ok: false }
    const buttons = [...controls.querySelectorAll(':scope > .pg-btn')]
    return {
      ok: true,
      right: Math.round(root.getBoundingClientRect().right - controls.getBoundingClientRect().right),
      between: buttons.length >= 2
        ? Math.round(buttons[1].getBoundingClientRect().top - buttons[0].getBoundingClientRect().bottom)
        : null,
      main: Math.round(grid.getBoundingClientRect().width),
    }
  })()`)
  check('дефолтные зазоры колонки возвращают прежнюю геометрию',
    ctrlRestored.ok === true && ctrlBack.ok === true
      && ctrlBack.right === 0 && ctrlBack.between === 4
      && Math.abs(ctrlBack.main - ctrlBefore.main) <= 1,
    { then: ctrlGaps, now: ctrlBack })

  // Охват и яркость свечения — тоже числа в настройках.
  const glowTuned = await evaluate(HOVER_STATE)
  check('охват свечения применяется: reach 4px со всех сторон',
    glowTuned.pad === 4
      && glowTuned.glowWidth === glowTuned.rootWidth + 8
      && glowTuned.glowHeight === glowTuned.rootHeight + 8
      && glowTuned.glowTop === -4
      && glowTuned.strength === '0.6'
      && Math.abs(glowTuned.fillAlpha - 0.09) < 0.02,
    glowTuned)
  check('охват и яркость сохранены в раскладке',
    typeof insetStored === 'string' && insetStored.includes('"glowPad":4')
      && insetStored.includes('"glowStrength":60'), insetStored)

  // Яркость — альфа заливки: 100% как в теме, 400% вчетверо плотнее.
  const setGlowStrength = async (value) => {
    await evaluate(`document.querySelector('[aria-label="Grid settings"], [aria-label="Настройки сетки"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
    await pause(350)
    await evaluate(`(() => {
      const input = document.querySelector('.pg-modal [data-pg-number="glowStrength"] .pg-input')
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(input, '${value}')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      return true
    })()`)
    await pause(450)
    return evaluate(HOVER_STATE)
  }
  const glowBright = await setGlowStrength(400)
  check('яркость 400% даёт вчетверо плотную заливку (заметно светлее потолка темы)',
    glowBright.strength === '4' && Math.abs(glowBright.fillAlpha - 0.6) < 0.03,
    glowBright)
  const glowMid = await setGlowStrength(150)
  check('яркость 150% — полторы альфы токена',
    glowMid.strength === '1.5' && Math.abs(glowMid.fillAlpha - 0.225) < 0.03,
    glowMid)

  // Своя сетка трея настраивается: 6 колонок кладут те же 10 панелей в 2 ряда,
  // и панель снова становится ниже — высота следует за наполненностью.
  await evaluate(`document.querySelector('[aria-label="Grid settings"], [aria-label="Настройки сетки"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  const colsSix = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    const input = modal ? modal.querySelector('[data-pg-number="trayCols"] .pg-input') : null
    if (!input) return { ok: false }
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(input, '6')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return { ok: true }
  })()`)
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await pause(450)
  const trayWide = await evaluate(TRAY_STATE)
  await shot('tray-6-cols.png')
  const storedTray = await evaluate(`window.localStorage.getItem(${JSON.stringify(STORE_KEY)})`)
  const trayRowsSix = Math.ceil(trayWide.items / 6)
  check('tray grid настраивается: 6 колонок — рядов ровно по содержимому',
    colsSix.ok === true && trayWide.cols === 6
      && trayWide.gridHeight === trayRowsSix * 30 + (trayRowsSix - 1) * 4,
    { cols: trayWide.cols, gridHeight: trayWide.gridHeight, rows: trayRowsSix, items: trayWide.items })
  check('панель стала ниже: высота идёт за содержимым', trayWide.height < trayBig.height,
    { six: trayWide.height, four: trayBig.height })
  check('настройка сетки трея сохранена',
    typeof storedTray === 'string' && storedTray.includes('"trayCols":6'), storedTray)

  // Клик мимо панели закрывает трей; повторный клик по кнопке — тоже.
  await evaluate(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, view: window }))`)
  await pause(350)
  check('клик мимо панели закрывает трей',
    (await evaluate(`!document.querySelector('[data-pg-tray]')`)) === true)
  await openTray()
  await pause(350)
  await openTray()
  await pause(350)
  check('повторный клик по кнопке закрывает трей',
    (await evaluate(`!document.querySelector('[data-pg-tray]')`)) === true)

  // В edit-режиме панели трея перетаскиваются в слоты — как раньше чипы.
  await evaluate(`document.querySelector('[aria-label="Edit layout"], [aria-label="Редактировать раскладку"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(350)
  await openTray()
  await pause(400)
  const trayEdit = await evaluate(TRAY_STATE)
  check('в edit-режиме панели трея перетаскиваются',
    trayEdit.open === true && trayEdit.draggable === trayEdit.items,
    { draggable: trayEdit.draggable, items: trayEdit.items })

  // Настоящий drag & drop из трея (портал в body) в слот сетки: сетка 1×1, слот
  // занят — значит панель меняется местами с вытесненной, но обе не теряются.
  const trayDrag = await evaluate(`(() => {
    const item = document.querySelector('[data-pg-tray-item]')
    const tile = document.querySelector('[data-pg-tile]')
    if (!item || !tile) return { ok: false }
    const data = new DataTransfer()
    item.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: data }))
    return { ok: true, id: item.getAttribute('data-pg-tray-item'), before: tile.getAttribute('data-pg-tile') }
  })()`)
  await pause(350)
  await evaluate(`(() => {
    const tile = document.querySelector('[data-pg-tile]')
    const data = new DataTransfer()
    tile.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }))
    tile.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
    return true
  })()`)
  await pause(500)
  const afterTrayDrag = await evaluate(STATE)
  const trayAfterDrag = await evaluate(TRAY_STATE)
  await shot('tray-drag.png')
  check('панель из трея встала в слот сетки',
    trayDrag.ok === true && afterTrayDrag.tiles.length === 1
      && afterTrayDrag.tiles[0].id === trayDrag.id,
    { dragged: trayDrag.id, tiles: afterTrayDrag.tiles.map((tile) => tile.id) })
  check('вытесненная панель уехала в трей, обе не потерялись',
    trayAfterDrag.open === true && trayAfterDrag.ids.includes(trayDrag.before)
      && !trayAfterDrag.ids.includes(trayDrag.id),
    { displaced: trayDrag.before, ids: trayAfterDrag.ids })
  await closeTray()
  await evaluate(`document.querySelector('[aria-label="Finish editing"], [aria-label="Завершить редактирование"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(350)

  // Сброс раскладки: сетка возвращается к 2×5, настройки трея — к дефолтам.
  await evaluate(`document.querySelector('[aria-label="Grid settings"], [aria-label="Настройки сетки"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  const resetFromDialog = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    const button = modal
      ? [...modal.querySelectorAll('.pg-btn-text')].find((node) => /Reset layout|Сбросить раскладку/.test(node.textContent ?? ''))
      : null
    if (button) button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return !!button
  })()`)
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await pause(450)
  const afterReset = await evaluate(STATE)
  const resetStored = await evaluate(`window.localStorage.getItem(${JSON.stringify(STORE_KEY)})`)
  check('«Сбросить раскладку» возвращает сетку 2×5 и дефолтный трей',
    resetFromDialog === true && afterReset.tiles.length === wide.tiles.length
      && afterReset.trayCount === wide.trayCount
      && (typeof resetStored !== 'string' || resetStored.includes('"trayCols":4')),
    { reset: resetFromDialog, tiles: afterReset.tiles.length, boot: wide.tiles.length, tray: resetStored })

  console.log('\n— настройка «убрать New Session» —')
  // Отступы, выставленные выше, возвращаем к дефолту (5/5): Reset layout ниже
  // проверяется отдельно, а остальным замерам большой воздух только мешает.
  await evaluate(`document.querySelector('[aria-label="Grid settings"], [aria-label="Настройки сетки"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(350)
  await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    const button = modal
      ? [...modal.querySelectorAll('.pg-btn-text')].find((node) => /Reset layout|Сбросить раскладку/.test(node.textContent ?? ''))
      : null
    if (button) button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    return !!button
  })()`)
  await pause(450)

  // Панель настроек закрылась на предыдущем шаге — открываем заново.
  await evaluate(`document.querySelector('[aria-label="Grid settings"], [aria-label="Настройки сетки"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  // Тумблер ищется по имени, а не по порядку: с появлением «переноса подписей»
  // третий по счёту свитч перестал быть «убрать New Session».
  const clickThirdSwitch = `(() => {
    const knob = document.querySelector('[data-pg-switch="hideNewSession"] .pg-switch')
    if (knob) knob.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return knob !== null
  })()`
  await evaluate(clickThirdSwitch)
  await pause(400)
  const hidden = await evaluate(`(() => {
    const knob = document.querySelector('[data-pg-switch="hideNewSession"] [role="switch"]')
    const button = ${NEW_SESSION_ROW}
    return {
      checked: knob ? knob.getAttribute('aria-checked') : null,
      display: button ? getComputedStyle(button).display : null,
      label: button ? button.getAttribute('aria-label') : null,
      stored: window.localStorage.getItem(${JSON.stringify(STORE_KEY)}),
    }
  })()`)
  await shot('hide-new-session.png')
  check('переключатель включён и сохранён в раскладке',
    hidden.checked === 'true' && typeof hidden.stored === 'string' && hidden.stored.includes('"hideNewSession":true'),
    hidden)
  check('кнопка New Session скрыта', hidden.display === 'none', hidden)
  // Кнопки нет — верхним видимым соседом стала шапка, и подъём блока должен
  // пересчитаться: воздух сверху обязан остаться равным воздуху снизу.
  await pause(400)
  const hiddenGaps = await evaluate(STATE)
  check('без кнопки New Session: воздух над сеткой снова равен нижнему',
    hiddenGaps.vertical.above !== null && hiddenGaps.vertical.below !== null
      && hiddenGaps.vertical.above >= 2 && hiddenGaps.vertical.above <= 8
      && Math.abs(hiddenGaps.vertical.above - hiddenGaps.vertical.below) <= 2,
    hiddenGaps.vertical)

  await evaluate(clickThirdSwitch)
  await pause(400)
  const restoredButton = await evaluate(`(() => {
    const button = ${NEW_SESSION_ROW}
    return button ? getComputedStyle(button).display : null
  })()`)
  check('выключение возвращает кнопку на место', restoredButton !== null && restoredButton !== 'none', restoredButton)

  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await pause(300)
  check('Escape закрывает панель', (await evaluate(`!!document.querySelector('.pg-modal')`)) === false)

  // Вернуть исходный порядок и выйти из edit-режима.
  await evaluate(`window.localStorage.removeItem(${JSON.stringify(STORE_KEY)})`)
  await evaluate(`window.localStorage.removeItem(${JSON.stringify(UI_KEY)})`)
  await evaluate(`document.querySelector('[aria-label="Finish editing"], [aria-label="Завершить редактирование"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  const restored = await evaluate(STATE)
  check('раскладка сброшена, плитки на месте', restored.tiles.length === wide.tiles.length,
    { tiles: restored.tiles.length, boot: wide.tiles.length, ids: restored.tiles.map((tile) => tile.id) })
  check('после сброса трей снова держит одну не поместившуюся панель',
    restored.trayToggle === true && restored.trayCount === wide.panels - wide.tiles.length,
    { toggle: restored.trayToggle, count: restored.trayCount })

  console.log('\n— свёрнутый сайдбар (рейка) —')
  await evaluate(`(() => {
    const toggle = [...document.querySelectorAll('button')].find((node) => /Collapse sidebar|Свернуть/i.test(node.getAttribute('aria-label') ?? ''))
    if (toggle) toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return !!toggle
  })()`)
  await pause(800)
  const rail = await evaluate(STATE)
  await shot('rail.png')
  check('рейка: компактный глиф вместо сетки', rail.mode === 'rail', rail.mode)
  // В рейке наша таблица не должна прятать ни одной чужой строки: строку
  // вправе скрывать только её собственный плагин (например, «Спутник» без
  // скрытых чатов). Поэтому сверяем не «видны все», а «видимость не меняется,
  // если выключить нашу таблицу».
  const railOwn = await evaluate(`(() => {
    const nav = document.querySelector('[data-pg-root]').closest('nav')
    const read = () => [...nav.children].map((node) => getComputedStyle(node).display !== 'none')
    const before = read()
    const style = document.querySelector('style[data-plugin="panels-grid"]')
    if (style) style.disabled = true
    const after = read()
    if (style) style.disabled = false
    return { before, after, differs: before.some((flag, index) => flag !== after[index]) }
  })()`)
  check('рейка: нативная полоса не тронута нашей таблицей', railOwn.differs === false,
    { hidden: rail.navHidden, ...railOwn })

  console.log('\n— консоль —')
  const problems = events.filter((event) => event.method === 'Runtime.exceptionThrown'
    || (event.method === 'Log.entryAdded' && event.params.entry.level === 'error')
    || (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error'))
  const own = problems.filter((event) => JSON.stringify(event.params).includes(PANEL_ID)
    || JSON.stringify(event.params).includes('panels-grid'))
  check('в консоли нет ошибок от panels-grid', own.length === 0,
    own.map((event) => JSON.stringify(event.params).slice(0, 200)))
  if (problems.length > own.length) {
    console.log(`  (прочие ошибки страницы, не от плагина: ${problems.length - own.length})`)
  }
} catch (error) {
  failures.push(String(error.message ?? error))
  console.log('ИСКЛЮЧЕНИЕ:', error.message ?? error)
} finally {
  chrome.kill('SIGTERM')
  socket.close()
}

console.log(`\nпроверок: ${checks}, провалено: ${failures.length}`)
if (failures.length > 0) {
  console.log('провалы:')
  for (const failure of failures) console.log(' -', failure)
}
console.log('скриншоты:', OUT)
process.exit(failures.length === 0 ? 0 : 1)
