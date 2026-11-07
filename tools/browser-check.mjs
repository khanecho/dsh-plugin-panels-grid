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

/** Снять состояние сетки из DOM. */
const STATE = `(() => {
  const root = document.querySelector('[data-pg-root]')
  if (!root) return { present: false }
  const mode = root.getAttribute('data-pg-root')
  const grid = root.querySelector('.pg-grid')
  const row = root.closest('button')
  const nav = row ? row.parentElement : null
  const region = nav ? nav.nextElementSibling : null
  const children = nav ? [...nav.children] : []
  return {
    present: true,
    mode,
    navChildren: children.length,
    navVisible: children.filter((node) => getComputedStyle(node).display !== 'none').length,
    navHidden: children.filter((node) => getComputedStyle(node).display === 'none')
      .map((node) => node.getAttribute('aria-label')),
    rowHeight: row ? Math.round(row.getBoundingClientRect().height) : null,
    gridWidth: grid ? Math.round(grid.getBoundingClientRect().width) : null,
    regionHeight: region ? Math.round(region.getBoundingClientRect().height) : null,
    tiles: [...root.querySelectorAll('[data-pg-tile]')].map((node) => ({
      id: node.getAttribute('data-pg-tile'),
      svg: node.querySelectorAll('svg').length,
      monogram: node.querySelector('.pg-mono') !== null,
      active: node.getAttribute('data-pg-active') === 'true',
    })),
    empties: root.querySelectorAll('[data-pg-empty]').length,
    chips: root.querySelectorAll('.pg-chip').length,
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
    stored: window.localStorage.getItem(${JSON.stringify(STORE_KEY)}),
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
  check('кнопки шапки держат размер 20×20 без отступов',
    wide.controlBoxes.length === 2 && wide.controlBoxes.every((box) =>
      box.width === 20 && box.height === 20 && box.padding === '0px'), wide.controlBoxes)
  check('глиф в кнопках шапки не схлопнут',
    wide.controlBoxes.length === 2 && wide.controlBoxes.every((box) => box.glyphWidth >= 12),
    wide.controlBoxes.map((box) => ({ label: box.label, glyphWidth: box.glyphWidth })))

  console.log('\n— освобождённая вертикаль —')
  // Штатная вертикаль: по 36px на строку + зазор 4px у каждой скрытой.
  const nativeHeight = (wide.navChildren - 1) * 40
  check('компактная сетка ниже штатного списка', wide.rowHeight < nativeHeight,
    { row: wide.rowHeight, native: nativeHeight })
  check('у списка workspace\'ов появилось место', wide.regionHeight >= 200, wide.regionHeight)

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
  await shot('settings.png')
  check('панель настроек открылась', dialog.open === true)
  check('семь числовых настроек', dialog.inputs === 7, dialog.inputs)
  check('четыре переключателя', dialog.switches === 4, dialog.switches)
  check('размещение по каждой панели', dialog.selects === wide.tiles.length,
    { selects: dialog.selects, tiles: wide.tiles.length })

  const geometry = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    if (!modal) return { open: false }
    const body = modal.querySelector('.pg-modal-body')
    const section = [...modal.querySelectorAll('.pg-section')]
      .find((node) => /Unplaced panels|Неразмещённые панели/.test(node.textContent ?? '')) ?? null
    const rect = modal.getBoundingClientRect()
    return {
      open: true,
      height: Math.round(rect.height),
      viewport: window.innerHeight,
      scroll: body ? { content: body.scrollHeight, box: body.clientHeight } : null,
      section: section !== null,
      rows: section ? section.querySelectorAll('.pg-row').length : 0,
    }
  })()`)
  check('категория «Неразмещённые панели» на месте с переключателем и тремя размерами',
    geometry.section === true && geometry.rows === 4, geometry)
  check('модалка влезает в окно, тело прокручивается',
    geometry.height <= geometry.viewport && geometry.scroll !== null,
    { height: geometry.height, viewport: geometry.viewport, scroll: geometry.scroll })

  console.log('\n— неразмещённые панели —')
  // Скрытие чипов действует вне edit-режима (в нём они нужны для drag & drop),
  // а edit-режим мы включили выше — гасим его тем же кнопками.
  await evaluate(`document.querySelector('[aria-label="Finish editing"], [aria-label="Завершить редактирование"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  // Сценарий пользователя: панель снята с размещения в списке «Размещение»,
  // но продолжает висеть чипом под сеткой.
  const unplaced = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    const select = modal ? modal.querySelector('.pg-select') : null
    if (!select) return { ok: false }
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set
    setter.call(select, '')
    select.dispatchEvent(new Event('change', { bubbles: true }))
    return { ok: true }
  })()`)
  await pause(500)

  const CHIP_STATE = `(() => {
    const root = document.querySelector('[data-pg-root="grid"]')
    const chip = root ? root.querySelector('.pg-chip') : null
    const rect = chip ? chip.getBoundingClientRect() : null
    return {
      chips: root ? root.querySelectorAll('.pg-chip').length : null,
      width: rect ? Math.round(rect.width) : null,
      height: rect ? Math.round(rect.height) : null,
      icon: chip && chip.querySelector('svg') ? Number(chip.querySelector('svg').getAttribute('width')) : null,
    }
  })()`
  const chipDefault = await evaluate(CHIP_STATE)
  await shot('unplaced-chip.png')
  check('снятая с размещения панель висит чипом под сеткой',
    unplaced.ok === true && chipDefault.chips === 1, { unplaced, chip: chipDefault })
  check('размер чипа по умолчанию', chipDefault.width === 26 && chipDefault.height === 22,
    chipDefault)
  check('иконка чипа по умолчанию', chipDefault.icon === 14, chipDefault)

  // Размеры чипа: три числовых поля своей категории.
  const sized = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    const inputs = modal ? [...modal.querySelectorAll('.pg-input')] : []
    if (inputs.length < 7) return { ok: false, count: inputs.length }
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    const values = ['40', '30', '20']
    for (let i = 0; i < 3; i += 1) {
      setter.call(inputs[4 + i], values[i])
      inputs[4 + i].dispatchEvent(new Event('input', { bubbles: true }))
    }
    return { ok: true }
  })()`)
  await pause(500)
  const chipSized = await evaluate(CHIP_STATE)
  check('ширина, высота и иконка применяются к чипу',
    sized.ok === true && chipSized.width === 40 && chipSized.height === 30 && chipSized.icon === 20,
    { sized, chip: chipSized })

  // Переключатель «скрыть неразмещённые панели».
  const clickUnplacedSwitch = `(() => {
    const modal = document.querySelector('.pg-modal')
    const switches = modal ? modal.querySelectorAll('[role="switch"]') : []
    switches[3]?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return switches.length
  })()`
  await evaluate(clickUnplacedSwitch)
  await pause(400)
  const chipHidden = await evaluate(CHIP_STATE)
  const unplacedStored = await evaluate(`window.localStorage.getItem(${JSON.stringify(STORE_KEY)})`)
  await shot('unplaced-hidden.png')
  check('настройка «скрыть неразмещённые» убирает чип', chipHidden.chips === 0, chipHidden)
  check('раскладка запомнила скрытие и размеры',
    typeof unplacedStored === 'string' && unplacedStored.includes('"hideUnplaced":true')
      && unplacedStored.includes('"unplacedWidth":40') && unplacedStored.includes('"unplacedIcon":20'),
    unplacedStored)

  await evaluate(clickUnplacedSwitch)
  await pause(400)
  const chipBack = await evaluate(CHIP_STATE)
  check('выключение возвращает чип с настроенным размером',
    chipBack.chips === 1 && chipBack.width === 40 && chipBack.icon === 20, chipBack)

  // Вернуть панель в сетку: следующие проверки считают плитки, и оставленная
  // в пуле панель сломала бы их предусловие («раскладка сброшена»).
  const resetFromDialog = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    const button = modal
      ? [...modal.querySelectorAll('.pg-btn-text')].find((node) => /Reset layout|Сбросить раскладку/.test(node.textContent ?? ''))
      : null
    if (button) button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return !!button
  })()`)
  await pause(400)
  const afterReset = await evaluate(STATE)
  check('«Сбросить раскладку» возвращает неразмещённую панель в сетку',
    resetFromDialog === true && afterReset.chips === 0 && afterReset.tiles.length === wide.tiles.length,
    { reset: resetFromDialog, chips: afterReset.chips, tiles: afterReset.tiles.length, boot: wide.tiles.length })

  console.log('\n— настройка «убрать New Session» —')
  const clickThirdSwitch = `(() => {
    const modal = document.querySelector('.pg-modal')
    const switches = modal ? modal.querySelectorAll('[role="switch"]') : []
    switches[2]?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return true
  })()`
  await evaluate(clickThirdSwitch)
  await pause(400)
  const hidden = await evaluate(`(() => {
    const modal = document.querySelector('.pg-modal')
    const switches = modal ? modal.querySelectorAll('[role="switch"]') : []
    const button = document.querySelector('div[data-slot="sidebar"] > div > button')
    return {
      checked: switches[2] ? switches[2].getAttribute('aria-checked') : null,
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

  await evaluate(clickThirdSwitch)
  await pause(400)
  const restoredButton = await evaluate(`(() => {
    const button = document.querySelector('div[data-slot="sidebar"] > div > button')
    return button ? getComputedStyle(button).display : null
  })()`)
  check('выключение возвращает кнопку на место', restoredButton !== null && restoredButton !== 'none', restoredButton)

  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
  await pause(300)
  check('Escape закрывает панель', (await evaluate(`!!document.querySelector('.pg-modal')`)) === false)

  // Вернуть исходный порядок и выйти из edit-режима.
  await evaluate(`window.localStorage.removeItem(${JSON.stringify(STORE_KEY)})`)
  await evaluate(`document.querySelector('[aria-label="Finish editing"], [aria-label="Завершить редактирование"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))`)
  await pause(400)
  const restored = await evaluate(STATE)
  check('раскладка сброшена, плитки на месте', restored.tiles.length === wide.tiles.length,
    { tiles: restored.tiles.length, boot: wide.tiles.length, ids: restored.tiles.map((tile) => tile.id) })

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
    const nav = document.querySelector('[data-pg-root]').closest('button').parentElement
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
