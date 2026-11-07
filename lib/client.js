/**
 * @khanecho/dsh-plugin-panels-grid — браузерная половина: сетка панелей в сайдбаре.
 *
 * ЗАДАЧА. Штатный сайдбар рисует кнопки глобальных панелей
 * (`sidebar.panellist`) вертикальным списком: каждая запись — своя строка
 * `min-height:36px`. Сторонние плагины (MCP, task board, context insights, …)
 * добавляют записи, список растёт вниз и выдавливает список workspace'ов.
 * Плагин превращает этот стек в настраиваемую сетку X×Y со своей кнопкой
 * edit (drag & drop) и settings (панель настроек), освобождая вертикаль.
 *
 * ПОЧЕМУ ЭТО РАБОТАЕТ ИМЕННО ТАК (устройство слота, проверено по 0.2.0-rc.2):
 *
 *  · `sidebar.panellist` — list-слот: ячейка = `id`, победитель ячейки —
 *    запись с МЕНЬШИМ priority. Мы добавляем СВОЮ запись (`id: panels-grid`,
 *    `order: -1000`) и не трогаем чужие: их записи остаются победителями своих
 *    ячеек и продолжают жить в реестре.
 *  · Штатный сайдбар рисует по одной строке-кнопке `button.panelRow` на
 *    запись, а глиф панели рендерит сам: `renderSlot('sidebar.panellist',
 *    {size, active}, {only: id})`. Наша сетка живёт внутри глифа НАШЕЙ строки.
 *  · `.panelRow` имеет только `min-height:36px`, а `.panelGlyph` не имеет
 *    фиксированных размеров — поэтому наш компонент получает реальное место в
 *    раскладке и раздвигает строку (список `flex:none`, колонка `flex:column`).
 *  · Нативные строки-соседи скрываются CSS-правилом от НАШЕГО маркера
 *    (`nav:has(> button [data-pg-root="grid"]) > button:not(:has([data-pg-root="grid"]))`):
 *    ни одного hashed-класса и ни одного имени чужого плагина здесь нет —
 *    опора только на тег `nav`, на структуру «строка-кнопка — прямой ребёнок
 *    списка» и на собственный атрибут. Если штатная разметка изменится, правило
 *    просто перестанет совпадать: нативные кнопки вернутся рядом с сеткой
 *    (заметная деградация, но не поломка).
 *  · ГЛИФЫ ЧУЖИХ ПАНЕЛЕЙ. Свой `renderSlot` запись получает только для
 *    СВОИХ объявленных детей, а `sidebar.panellist` объявлен штатным сайдбаром
 *    (переобъявить нельзя — «already declared»). Поэтому плитка рендерит глиф
 *    панели напрямую: берёт победившую запись ячейки (`ctx.slots.entriesOfSlot`)
 *    и вызывает её компонент с теми же стандартными пропсами, которые
 *    renderer передал нам. Записи, объявившие собственный `inject` (таких среди
 *    глифов нет), в relay не идут — для них рисуется монограмма. Ошибка любого
 *    глифа ловится собственным error boundary плитки, поэтому падение чужого
 *    глифа не может уронить нашу запись.
 *
 * ПОВЕРХНОСТИ.
 *  · Строка в `sidebar.panellist`: сетка X×Y, справа — кнопки edit и settings,
 *    по краям — ручки изменения размера (правый край → колонки, нижний → ряды).
 *  · Edit-режим: плитки перетаскиваются (HTML5 DnD), пустой слот принимает
 *    плитку, у занятой плитки появляется «×» (убрать панель из сетки).
 *  · Панель настроек (портал в document.body): колонки/ряды/высота ячейки/зазор/
 *    подписи, категория неразмещённых панелей (скрыть, ширина/высота/иконка чипа),
 *    размещение каждой панели по слотам, сброс раскладки.
 *  · В свёрнутом сайдбаре (rail) рисуется компактный глиф: клик разворачивает
 *    сайдбар, нативные иконки в рейке остаются на месте.
 *  · Настройка «убрать New Session»: гасит штатную кнопку создания сессии
 *    структурным правилом от НАШЕГО атрибута
 *    (`div[data-slot="sidebar"] > div > button:has(+ nav)`). Кнопка живёт не в
 *    слоте, а прямо в сайдбаре, поэтому убрать её можно только CSS. В рейке
 *    гейт не совпадает (наша запись там в режиме `rail`) — иконка остаётся,
 *    иначе в свёрнутом сайдбаре пропал бы единственный клик «новая сессия».
 *
 * ХРАНЕНИЕ. Раскладка — localStorage (`dsh-panels-grid.v1`): это UI-состояние
 * этого браузера, а не настройка хоста. Значения по умолчанию для СВЕЖЕЙ
 * раскладки берутся из Config плагина через GET /panels-grid/config (см.
 * lib/index.js); недоступный маршрут просто оставляет встроенные дефолты.
 *
 * Собран вручную в формате фабрики __ModuleLoader__ — сборка не нужна.
 * Из платформенных модулей берём только react и react-dom (createPortal).
 */

window.__ModuleLoader__.load({
  id: '@khanecho/dsh-plugin-panels-grid',
  factory: function (require) {
    var module = { exports: {} }
    var exports = module.exports

    var react = require('react')
    var reactDom = require('react-dom')
    var h = react.createElement
    var useEffect = react.useEffect
    var useMemo = react.useMemo
    var useRef = react.useRef
    var useState = react.useState

    /** Слот-хозяин: он же источник списка панелей. */
    var SLOT = 'sidebar.panellist'
    /** id нашей записи; он же — маркер «эту строку рисуем мы». */
    var PANEL_ID = 'panels-grid'
    /** Словарный namespace. */
    var NS = 'panelsGrid'
    /** Ключ раскладки в localStorage. */
    var STORE_KEY = 'dsh-panels-grid.v1'
    /** Атрибут корня: `grid` — сетка (нативные строки скрыты), `rail` — рейка. */
    var ROOT_ATTR = 'data-pg-root'
    /** Маршрут дефолтов на хосте. */
    var ROUTE_CONFIG = '/panels-grid/config'

    /** Встроенные дефолты: сетка 2×5 (совпадают с Config host-половины). */
    var DEFAULTS = {
      cols: 2, rows: 5, cell: 34, gap: 4, showLabels: false, compact: true, hideNewSession: false,
      hideUnplaced: false, unplacedWidth: 26, unplacedHeight: 22, unplacedIcon: 14,
    }
    /** Пределы размеров: зеркало LIMITS из lib/index.js. */
    var LIMITS = {
      cols: [1, 8], rows: [1, 12], cell: [22, 72], gap: [0, 12],
      unplacedWidth: [16, 120], unplacedHeight: [16, 72], unplacedIcon: [8, 48],
    }

    /** Немедленная проверка на закрытый вход модуля. */
    var warnedGlyph = false

    // ── Словари ────────────────────────────────────────────────────────────
    // `en` обязателен: цепочка fallback локали завершается английским.

    var en = {
      'grid.title': 'Panels',
      'grid.edit': 'Edit layout',
      'grid.done': 'Finish editing',
      'grid.settings': 'Grid settings',
      'grid.empty': 'Empty slot',
      'grid.remove': 'Remove from grid',
      'grid.resizeCols': 'Drag to change columns',
      'grid.resizeRows': 'Drag to change rows',
      'grid.overflow': 'Not in the grid',
      'settings.title': 'Panels grid',
      'settings.subtitle': 'Arrange the sidebar panel buttons into a grid.',
      'settings.cols': 'Columns',
      'settings.rows': 'Rows',
      'settings.cell': 'Row height (px)',
      'settings.gap': 'Gap (px)',
      'settings.labels': 'Show labels',
      'settings.compact': 'Hide empty rows',
      'settings.hideNewSession': 'Hide “New Session”',
      'settings.hideNewSessionHint': 'Frees a row in the expanded sidebar. The collapsed rail keeps its icon; the keyboard shortcut still starts a session.',
      'settings.placement': 'Placement',
      'settings.placementHint': 'Drag tiles in the sidebar, or pick a slot here.',
      'settings.unplaced': 'Not placed',
      'settings.slot': 'Slot',
      'settings.reset': 'Reset layout',
      'settings.close': 'Close',
      'settings.closeLabel': 'Close settings',
      'settings.used': 'Slots used',
      'settings.unplacedSection': 'Unplaced panels',
      'settings.hideUnplaced': 'Hide unplaced panels',
      'settings.hideUnplacedHint': 'Panels taken out of the grid — or that no longer fit — stop showing under it. Edit mode still shows them, so you can drag one back.',
      'settings.unplacedWidth': 'Width (px)',
      'settings.unplacedHeight': 'Height (px)',
      'settings.unplacedIcon': 'Icon (px)',
    }

    var ru = {
      'grid.title': 'Панели',
      'grid.edit': 'Редактировать раскладку',
      'grid.done': 'Завершить редактирование',
      'grid.settings': 'Настройки сетки',
      'grid.empty': 'Пустой слот',
      'grid.remove': 'Убрать из сетки',
      'grid.resizeCols': 'Потяните, чтобы изменить число колонок',
      'grid.resizeRows': 'Потяните, чтобы изменить число рядов',
      'grid.overflow': 'Вне сетки',
      'settings.title': 'Сетка панелей',
      'settings.subtitle': 'Разложите кнопки панелей сайдбара по сетке.',
      'settings.cols': 'Колонки',
      'settings.rows': 'Ряды',
      'settings.cell': 'Высота ряда (px)',
      'settings.gap': 'Зазор (px)',
      'settings.labels': 'Показывать подписи',
      'settings.compact': 'Скрывать пустые ряды',
      'settings.hideNewSession': 'Убрать «New Session»',
      'settings.hideNewSessionHint': 'Освобождает ряд в развёрнутом сайдбаре. В свёрнутой рейке иконка остаётся; горячая клавиша по-прежнему создаёт сессию.',
      'settings.placement': 'Размещение',
      'settings.placementHint': 'Перетаскивайте плитки в сайдбаре или выберите слот здесь.',
      'settings.unplaced': 'Не размещена',
      'settings.slot': 'Слот',
      'settings.reset': 'Сбросить раскладку',
      'settings.close': 'Готово',
      'settings.closeLabel': 'Закрыть настройки',
      'settings.used': 'Занято слотов',
      'settings.unplacedSection': 'Неразмещённые панели',
      'settings.hideUnplaced': 'Скрыть неразмещённые панели',
      'settings.hideUnplacedHint': 'Панели, убранные из сетки или переставшие в неё вмещаться, больше не показываются под ней. В режиме редактирования они видны — панель можно вернуть перетаскиванием.',
      'settings.unplacedWidth': 'Ширина (px)',
      'settings.unplacedHeight': 'Высота (px)',
      'settings.unplacedIcon': 'Иконка (px)',
    }

    var zh = {
      'grid.title': '面板',
      'grid.edit': '编辑布局',
      'grid.done': '完成编辑',
      'grid.settings': '网格设置',
      'grid.empty': '空槽位',
      'grid.remove': '从网格移除',
      'grid.resizeCols': '拖动以更改列数',
      'grid.resizeRows': '拖动以更改行数',
      'grid.overflow': '未放入网格',
      'settings.title': '面板网格',
      'settings.subtitle': '将侧边栏面板按钮排列成网格。',
      'settings.cols': '列数',
      'settings.rows': '行数',
      'settings.cell': '行高 (px)',
      'settings.gap': '间距 (px)',
      'settings.labels': '显示标签',
      'settings.compact': '隐藏空行',
      'settings.hideNewSession': '隐藏“新建会话”',
      'settings.hideNewSessionHint': '在展开的侧边栏中腾出一行。收起为窄栏时图标保留；快捷键仍可新建会话。',
      'settings.placement': '放置',
      'settings.placementHint': '在侧边栏拖动磁贴，或在此选择槽位。',
      'settings.unplaced': '未放置',
      'settings.slot': '槽位',
      'settings.reset': '重置布局',
      'settings.close': '完成',
      'settings.closeLabel': '关闭设置',
      'settings.used': '已用槽位',
      'settings.unplacedSection': '未放置面板',
      'settings.hideUnplaced': '隐藏未放置面板',
      'settings.hideUnplacedHint': '从网格中移除或放不下的面板不再显示在网格下方。编辑模式仍会显示它们，可以拖回网格。',
      'settings.unplacedWidth': '宽度 (px)',
      'settings.unplacedHeight': '高度 (px)',
      'settings.unplacedIcon': '图标 (px)',
    }

    // ── Раскладка: чтение, нормализация, запись ────────────────────────────

    /**
     * Округлить и зажать число в пределы.
     * @param value - сырое значение.
     * @param range - пара [min, max].
     * @param fallback - значение при невалидном входе.
     * @returns целое в пределах.
     */
    function clampInt(value, range, fallback) {
      var n = typeof value === 'number' ? value : parseFloat(value)
      if (!isFinite(n)) return fallback
      n = Math.round(n)
      if (n < range[0]) return range[0]
      if (n > range[1]) return range[1]
      return n
    }

    /**
     * Привести произвольный объект раскладки к валидному виду.
     * @param raw - сохранённая или пришедшая с хоста раскладка.
     * @param base - источник дефолтов.
     * @returns валидная раскладка с `slots` длины cols*rows и списком `pool`.
     */
    function normalizeLayout(raw, base) {
      var src = base || DEFAULTS
      var out = {
        cols: clampInt(raw && raw.cols, LIMITS.cols, src.cols),
        rows: clampInt(raw && raw.rows, LIMITS.rows, src.rows),
        cell: clampInt(raw && raw.cell, LIMITS.cell, src.cell),
        gap: clampInt(raw && raw.gap, LIMITS.gap, src.gap),
        showLabels: raw && typeof raw.showLabels === 'boolean' ? raw.showLabels : src.showLabels === true,
        compact: raw && typeof raw.compact === 'boolean' ? raw.compact : src.compact !== false,
        hideNewSession: raw && typeof raw.hideNewSession === 'boolean' ? raw.hideNewSession : src.hideNewSession === true,
        hideUnplaced: raw && typeof raw.hideUnplaced === 'boolean' ? raw.hideUnplaced : src.hideUnplaced === true,
        unplacedWidth: clampInt(raw && raw.unplacedWidth, LIMITS.unplacedWidth, src.unplacedWidth),
        unplacedHeight: clampInt(raw && raw.unplacedHeight, LIMITS.unplacedHeight, src.unplacedHeight),
        unplacedIcon: clampInt(raw && raw.unplacedIcon, LIMITS.unplacedIcon, src.unplacedIcon),
      }
      var count = out.cols * out.rows
      var incoming = raw && Array.isArray(raw.slots) ? raw.slots : []
      var slots = []
      var seen = {}
      for (var i = 0; i < count; i++) {
        var id = typeof incoming[i] === 'string' && incoming[i].length > 0 ? incoming[i] : null
        if (id !== null && seen[id] === true) id = null
        if (id !== null) seen[id] = true
        slots.push(id)
      }
      var rawPool = raw && Array.isArray(raw.pool) ? raw.pool : []
      var pool = []
      for (var p = 0; p < rawPool.length; p++) {
        var candidate = rawPool[p]
        if (typeof candidate !== 'string' || candidate.length === 0) continue
        if (seen[candidate] === true || pool.indexOf(candidate) !== -1) continue
        pool.push(candidate)
      }
      out.slots = slots
      out.pool = pool
      return out
    }

    /**
     * Прочитать раскладку из localStorage.
     * @returns сырой объект или null.
     */
    function readStored() {
      try {
        var text = window.localStorage.getItem(STORE_KEY)
        if (text === null || text.length === 0) return null
        var parsed = JSON.parse(text)
        return parsed && typeof parsed === 'object' ? parsed : null
      } catch (error) {
        return null
      }
    }

    /**
     * Записать раскладку в localStorage (тихо игнорируем запрет хранилища).
     * @param layout - нормализованная раскладка.
     */
    function writeStored(layout) {
      try {
        window.localStorage.setItem(STORE_KEY, JSON.stringify({
          v: 1,
          cols: layout.cols,
          rows: layout.rows,
          cell: layout.cell,
          gap: layout.gap,
          showLabels: layout.showLabels,
          compact: layout.compact,
          hideNewSession: layout.hideNewSession === true,
          hideUnplaced: layout.hideUnplaced === true,
          unplacedWidth: layout.unplacedWidth,
          unplacedHeight: layout.unplacedHeight,
          unplacedIcon: layout.unplacedIcon,
          slots: layout.slots,
          pool: layout.pool,
        }))
      } catch (error) {
        /* приватный режим / квота: раскладка живёт до перезагрузки */
      }
    }

    // ── Панели: чтение записей слота ──────────────────────────────────────

    /**
     * Разрешить label записи слота (строка или thunk).
     * @param entry - запись реестра слотов.
     * @returns текст подписи, с fallback на id.
     */
    function labelOf(entry) {
      var raw = entry && entry.options ? entry.options.label : undefined
      var value
      if (typeof raw === 'function') {
        try {
          value = raw()
        } catch (error) {
          value = undefined
        }
      } else {
        value = raw
      }
      if (typeof value === 'string' && value.length > 0) return value
      return entry && entry.options && typeof entry.options.id === 'string' ? entry.options.id : ''
    }

    /**
     * Активная панель основной колонки: `null` — беседа. Источник — источник
     * `panelInfo` сервиса `ctx.layout`; сборка без него даёт `undefined`
     * («неизвестно»), и клик остаётся обычным выбором, без переключения.
     * @param ctx - клиентский контекст плагина.
     * @returns id панели, `null` или `undefined`.
     */
    function activePanelIdOf(ctx) {
      var layout = ctx.layout
      var info = layout && layout.panelInfo
      if (info === undefined || info === null || typeof info.getSnapshot !== 'function') return undefined
      try {
        var snapshot = info.getSnapshot()
        var id = snapshot && snapshot.activePanelId
        return typeof id === 'string' && id.length > 0 ? id : null
      } catch (error) {
        return undefined
      }
    }

    /**
     * Список панелей сайдбара: победители ячеек слота без нашей записи.
     * @param ctx - клиентский контекст плагина.
     * @returns массив `{ id, label, entry }` в порядке ledger'а.
     */
    function readPanels(ctx) {
      var winners
      try {
        winners = ctx.slots.entriesOfSlot(SLOT)
      } catch (error) {
        winners = []
      }
      var out = []
      for (var i = 0; i < winners.length; i++) {
        var entry = winners[i]
        var id = entry && entry.options ? entry.options.id : undefined
        if (typeof id !== 'string' || id.length === 0 || id === PANEL_ID) continue
        out.push({ id: id, label: labelOf(entry), entry: entry })
      }
      return out
    }

    /**
     * Разложить панели по слотам: явная раскладка, затем авторазмещение
     * неразмещённых и не отложенных в `pool`, остаток — в overflow.
     * @param layout - нормализованная раскладка.
     * @param panels - список панелей.
     * @returns `{ cells, overflow }`.
     */
    function computePlacement(layout, panels) {
      var cells = layout.slots.slice()
      var byId = {}
      var i
      for (i = 0; i < panels.length; i++) byId[panels[i].id] = panels[i]
      for (i = 0; i < cells.length; i++) {
        if (cells[i] !== null && byId[cells[i]] === undefined) cells[i] = null
      }
      var placed = {}
      for (i = 0; i < cells.length; i++) if (cells[i] !== null) placed[cells[i]] = true
      var pooled = {}
      for (i = 0; i < layout.pool.length; i++) pooled[layout.pool[i]] = true
      var overflow = []
      for (i = 0; i < panels.length; i++) {
        var id = panels[i].id
        if (placed[id] === true) continue
        if (pooled[id] === true) {
          overflow.push(panels[i])
          continue
        }
        var free = cells.indexOf(null)
        if (free === -1) {
          overflow.push(panels[i])
          continue
        }
        cells[free] = id
      }
      return { cells: cells, overflow: overflow }
    }

    // ── Иконки (свои, без импорта ui-primitives) ──────────────────────────

    /**
     * Глиф-иконка из набора плагина.
     * @param props - `name`, `size`.
     * @returns svg.
     */
    function PgIcon(props) {
      var size = props.size || 14
      var paths = {
        edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
        tune: 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z',
        close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
      }
      var d = paths[props.name]
      if (d === undefined) return null
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': 'true',
        focusable: 'false', style: { display: 'block', fill: 'currentColor' },
      }, h('path', { d: d }))
    }

    /**
     * Глиф «сетка 3×3» для свёрнутого сайдбара.
     * @param props - `size`.
     * @returns svg.
     */
    function PgGridGlyph(props) {
      var size = props.size || 18
      var dots = []
      for (var row = 0; row < 3; row++) {
        for (var col = 0; col < 3; col++) {
          dots.push(h('rect', {
            key: row + ':' + col,
            x: 3 + col * 6.5, y: 3 + row * 6.5, width: 5, height: 5, rx: 1.4,
          }))
        }
      }
      return h('svg', {
        width: size, height: size, viewBox: '0 0 22 22', 'aria-hidden': 'true',
        focusable: 'false', style: { display: 'block' },
      }, h('g', { fill: 'currentColor', opacity: 0.85 }, dots))
    }

    // ── Relay: рендер глифа чужой панели ─────────────────────────────────

    /** Error boundary одной плитки: падение чужого глифа не роняет нашу запись. */
    class GlyphBoundary extends react.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }

      static getDerivedStateFromError() {
        return { failed: true }
      }

      componentDidCatch(error) {
        if (!warnedGlyph) {
          warnedGlyph = true
          console.warn('[panels-grid] panel glyph failed to render:', this.props.panelId, error)
        }
      }

      render() {
        return this.state.failed === true ? this.props.fallback : this.props.children
      }
    }

    /**
     * Монограмма — запасной глиф панели.
     * @param props - `label`.
     * @returns span.
     */
    function Monogram(props) {
      var text = typeof props.label === 'string' && props.label.length > 0
        ? props.label.slice(0, 1).toUpperCase()
        : '·'
      return h('span', { className: 'pg-mono', 'aria-hidden': 'true' }, text)
    }

    /**
     * Глиф панели: компонент-победитель ячейки слота, отрендеренный с теми же
     * стандартными пропсами, что renderer дал нам, плюс owner-пропсы плитки.
     * Записи со своим `inject` не relay-ятся (их бизнес-фейс не восстановить) —
     * для них монограмма.
     * @param props - `panel`, `size`, `active`, `forward`, `translate`.
     * @returns узел глифа.
     */
    function Glyph(props) {
      var panel = props.panel
      var entry = panel ? panel.entry : undefined
      var fallback = h(Monogram, { label: panel ? panel.label : '' })
      if (entry === undefined || typeof entry.component !== 'function' || entry.inject !== undefined) {
        return fallback
      }
      var childProps = {}
      var forward = props.forward
      for (var key in forward) {
        if (Object.prototype.hasOwnProperty.call(forward, key)) childProps[key] = forward[key]
      }
      childProps.size = props.size
      childProps.active = props.active === true
      if (props.translate !== undefined) {
        var bound = props.translate(entry.locale)
        if (typeof bound === 'function') childProps.t = bound
      }
      return h(GlyphBoundary, { panelId: panel.id, fallback: fallback },
        h(entry.component, childProps))
    }

    // ── Плитка ───────────────────────────────────────────────────────────

    /**
     * Состояние «панель выбрана в основной колонке». Хук слота приходит
     * пропсом; отсутствие хука (другая сборка) даёт неактивную плитку вместо
     * падения записи.
     * @param usePanelInfo - селектор-хук слота.
     * @param id - id панели.
     * @returns признак активности.
     */
    function useActive(usePanelInfo, id) {
      if (typeof usePanelInfo !== 'function') return false
      return usePanelInfo(function (info) {
        return info !== undefined && info !== null && info.activePanelId === id
      }) === true
    }

    /**
     * Обработчики слота-цели сброса (HTML5 DnD); вне edit-режима — пусто.
     * @param props - `editing`, `index`, `onDragOver`, `onDrop`.
     * @returns набор пропсов для узла-цели.
     */
    function dropProps(props) {
      if (props.editing !== true) return {}
      return {
        onDragOver: function (event) {
          event.preventDefault()
          event.stopPropagation()
          if (event.dataTransfer !== undefined && event.dataTransfer !== null) {
            event.dataTransfer.dropEffect = 'move'
          }
          props.onDragOver(props.index)
        },
        onDrop: function (event) {
          event.preventDefault()
          event.stopPropagation()
          props.onDrop(props.index)
        },
      }
    }

    /**
     * Плитка панели: глиф + (опционально) подпись; клик открывает панель,
     * в edit-режиме плитка перетаскивается, принимает сброс и получает «×».
     * @param props - пропсы плитки и общие пропсы сетки.
     * @returns узел плитки.
     */
    function Tile(props) {
      var panel = props.panel
      var active = useActive(props.usePanelInfo, panel.id)
      var editing = props.editing === true
      var children = []
      children.push(h(Glyph, {
        key: 'glyph',
        panel: panel,
        size: props.size,
        active: active,
        forward: props.forward,
        translate: props.translate,
      }))
      if (props.showLabels === true) {
        children.push(h('span', { key: 'label', className: 'pg-tile-text' }, panel.label))
      }
      if (editing) {
        children.push(h('span', {
          key: 'remove',
          className: 'pg-remove',
          role: 'button',
          tabIndex: -1,
          title: props.t('grid.remove'),
          'aria-label': props.t('grid.remove'),
          onClick: function (event) {
            event.stopPropagation()
            event.preventDefault()
            props.onUnplace(props.index)
          },
        }, h(PgIcon, { name: 'close', size: 11 })))
      }
      var className = 'pg-tile'
      if (props.dropTarget === true) className += ' pg-drop'
      var nodeProps = {
        className: className,
        role: 'button',
        tabIndex: 0,
        title: panel.label,
        'data-pg-tile': panel.id,
        'data-pg-active': active ? 'true' : undefined,
        'data-pg-drag': props.dragging === true ? 'true' : undefined,
        draggable: editing,
        onClick: function (event) {
          event.stopPropagation()
          if (props.dragging === true) return
          props.onSelect(panel.id)
        },
        onKeyDown: function (event) {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          event.stopPropagation()
          props.onSelect(panel.id)
        },
      }
      if (editing) {
        nodeProps.onDragStart = function (event) {
          event.stopPropagation()
          try {
            event.dataTransfer.setData('text/plain', String(props.index))
            event.dataTransfer.effectAllowed = 'move'
          } catch (error) { /* Safari без dataTransfer на кастомных drag */ }
          props.onDragStart(props.index)
        }
        nodeProps.onDragEnd = function (event) {
          event.stopPropagation()
          props.onDragEnd()
        }
      }
      var drop = dropProps(props)
      for (var key in drop) nodeProps[key] = drop[key]
      return h('div', nodeProps, children)
    }

    /**
     * Пустой слот: цель сброса в edit-режиме.
     * @param props - пропсы слота и общие пропсы сетки.
     * @returns узел слота.
     */
    function EmptySlot(props) {
      var className = 'pg-tile pg-empty'
      if (props.dropTarget === true) className += ' pg-drop'
      var nodeProps = {
        className: className,
        'data-pg-empty': String(props.index),
        title: props.editing === true ? props.t('grid.empty') : undefined,
        onClick: function (event) {
          event.stopPropagation()
        },
      }
      var drop = dropProps(props)
      for (var key in drop) nodeProps[key] = drop[key]
      return h('div', nodeProps)
    }

    // ── Панель настроек ──────────────────────────────────────────────────

    /**
     * Одна числовая настройка.
     * @param props - `label`, `value`, `min`, `max`, `onChange`.
     * @returns строка настройки.
     */
    function NumberRow(props) {
      return h('label', { className: 'pg-row' },
        h('span', { className: 'pg-row-label' }, props.label),
        h('input', {
          className: 'pg-input',
          type: 'number',
          min: props.min,
          max: props.max,
          step: 1,
          value: props.value,
          onChange: function (event) {
            props.onChange(event.target.value)
          },
        }))
    }

    /**
     * Модальная панель настроек сетки (портал в document.body).
     * @param props - `layout`, `panels`, `cells`, `onChange`, `onPlace`, `onReset`, `onClose`, `t`.
     * @returns узел модалки.
     */
    function SettingsDialog(props) {
      var dialogRef = useRef(null)
      var layout = props.layout
      var t = props.t
      useEffect(function () {
        function onKey(event) {
          if (event.key === 'Escape') {
            event.stopPropagation()
            props.onClose()
          }
        }
        document.addEventListener('keydown', onKey, true)
        var node = dialogRef.current
        if (node !== null && typeof node.focus === 'function') node.focus()
        return function () {
          document.removeEventListener('keydown', onKey, true)
        }
      }, [])
      var slotCount = layout.cols * layout.rows
      var used = 0
      for (var i = 0; i < props.cells.length; i++) if (props.cells[i] !== null) used += 1
      var rows = []
      rows.push(h('div', { className: 'pg-modal-head', key: 'head' },
        h('div', { key: 'titles' },
          h('div', { className: 'pg-modal-title' }, t('settings.title')),
          h('div', { className: 'pg-modal-sub' }, t('settings.subtitle'))),
        h('div', {
          key: 'close', className: 'pg-btn', role: 'button', tabIndex: 0,
          title: t('settings.closeLabel'), 'aria-label': t('settings.closeLabel'),
          onClick: props.onClose,
          onKeyDown: function (event) {
            if (event.key === 'Enter' || event.key === ' ') props.onClose()
          },
        }, h(PgIcon, { name: 'close', size: 13 }))))

      rows.push(h('div', { className: 'pg-modal-body', key: 'body' },
        h('div', { className: 'pg-grid2', key: 'nums' },
          h(NumberRow, {
            key: 'cols', label: t('settings.cols'), value: layout.cols,
            min: LIMITS.cols[0], max: LIMITS.cols[1],
            onChange: function (value) { props.onChange({ cols: value }) },
          }),
          h(NumberRow, {
            key: 'rows', label: t('settings.rows'), value: layout.rows,
            min: LIMITS.rows[0], max: LIMITS.rows[1],
            onChange: function (value) { props.onChange({ rows: value }) },
          }),
          h(NumberRow, {
            key: 'cell', label: t('settings.cell'), value: layout.cell,
            min: LIMITS.cell[0], max: LIMITS.cell[1],
            onChange: function (value) { props.onChange({ cell: value }) },
          }),
          h(NumberRow, {
            key: 'gap', label: t('settings.gap'), value: layout.gap,
            min: LIMITS.gap[0], max: LIMITS.gap[1],
            onChange: function (value) { props.onChange({ gap: value }) },
          })),
        h('label', { className: 'pg-row pg-row-switch', key: 'labels' },
          h('span', { className: 'pg-row-label' }, t('settings.labels')),
          h('span', {
            className: 'pg-switch',
            role: 'switch',
            tabIndex: 0,
            'aria-checked': layout.showLabels === true ? 'true' : 'false',
            'data-pg-on': layout.showLabels === true ? 'true' : undefined,
            onClick: function () { props.onChange({ showLabels: layout.showLabels !== true }) },
            onKeyDown: function (event) {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                props.onChange({ showLabels: layout.showLabels !== true })
              }
            },
          }, h('span', { className: 'pg-switch-knob' }))),
        h('label', { className: 'pg-row pg-row-switch', key: 'compact' },
          h('span', { className: 'pg-row-label' }, t('settings.compact')),
          h('span', {
            className: 'pg-switch',
            role: 'switch',
            tabIndex: 0,
            'aria-checked': layout.compact === true ? 'true' : 'false',
            'data-pg-on': layout.compact === true ? 'true' : undefined,
            onClick: function () { props.onChange({ compact: layout.compact !== true }) },
            onKeyDown: function (event) {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                props.onChange({ compact: layout.compact !== true })
              }
            },
          }, h('span', { className: 'pg-switch-knob' }))),
        h('label', { className: 'pg-row pg-row-switch', key: 'hideNewSession' },
          h('span', { className: 'pg-row-label' }, t('settings.hideNewSession')),
          h('span', {
            className: 'pg-switch',
            role: 'switch',
            tabIndex: 0,
            'aria-checked': layout.hideNewSession === true ? 'true' : 'false',
            'data-pg-on': layout.hideNewSession === true ? 'true' : undefined,
            onClick: function () { props.onChange({ hideNewSession: layout.hideNewSession !== true }) },
            onKeyDown: function (event) {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                props.onChange({ hideNewSession: layout.hideNewSession !== true })
              }
            },
          }, h('span', { className: 'pg-switch-knob' }))),
        h('div', { className: 'pg-muted pg-hint', key: 'hideNewSessionHint' }, t('settings.hideNewSessionHint')),
        h('div', { className: 'pg-section', key: 'unplaced' },
          h('div', { className: 'pg-section-head' },
            h('span', null, t('settings.unplacedSection'))),
          h('label', { className: 'pg-row pg-row-switch', key: 'hideUnplaced' },
            h('span', { className: 'pg-row-label' }, t('settings.hideUnplaced')),
            h('span', {
              className: 'pg-switch',
              role: 'switch',
              tabIndex: 0,
              'aria-checked': layout.hideUnplaced === true ? 'true' : 'false',
              'data-pg-on': layout.hideUnplaced === true ? 'true' : undefined,
              onClick: function () { props.onChange({ hideUnplaced: layout.hideUnplaced !== true }) },
              onKeyDown: function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  props.onChange({ hideUnplaced: layout.hideUnplaced !== true })
                }
              },
            }, h('span', { className: 'pg-switch-knob' }))),
          h('div', { className: 'pg-muted pg-hint', key: 'hideUnplacedHint' }, t('settings.hideUnplacedHint')),
          h('div', { className: 'pg-grid2', key: 'unplacedSizes' },
            h(NumberRow, {
              key: 'uw', label: t('settings.unplacedWidth'), value: layout.unplacedWidth,
              min: LIMITS.unplacedWidth[0], max: LIMITS.unplacedWidth[1],
              onChange: function (value) { props.onChange({ unplacedWidth: value }) },
            }),
            h(NumberRow, {
              key: 'uh', label: t('settings.unplacedHeight'), value: layout.unplacedHeight,
              min: LIMITS.unplacedHeight[0], max: LIMITS.unplacedHeight[1],
              onChange: function (value) { props.onChange({ unplacedHeight: value }) },
            }),
            h(NumberRow, {
              key: 'ui', label: t('settings.unplacedIcon'), value: layout.unplacedIcon,
              min: LIMITS.unplacedIcon[0], max: LIMITS.unplacedIcon[1],
              onChange: function (value) { props.onChange({ unplacedIcon: value }) },
            }))),
        h('div', { className: 'pg-section', key: 'placement' },
          h('div', { className: 'pg-section-head' },
            h('span', null, t('settings.placement')),
            h('span', { className: 'pg-muted' }, t('settings.used') + ': ' + used + ' / ' + slotCount)),
          h('div', { className: 'pg-muted pg-hint' }, t('settings.placementHint')),
          h('div', { className: 'pg-place-list' },
            props.panels.length === 0
              ? h('div', { className: 'pg-muted' }, '—')
              : props.panels.map(function (panel) {
                var slot = props.cells.indexOf(panel.id)
                return h('div', { className: 'pg-place-row', key: panel.id },
                  h('span', { className: 'pg-place-name', title: panel.label }, panel.label),
                  h('select', {
                    className: 'pg-select',
                    value: slot === -1 ? '' : String(slot),
                    onChange: function (event) {
                      props.onPlace(panel.id, event.target.value === '' ? null : parseInt(event.target.value, 10))
                    },
                  }, [h('option', { key: 'none', value: '' }, t('settings.unplaced'))].concat(
                    props.cells.map(function (value, index) {
                      return h('option', { key: 's' + index, value: String(index) },
                        t('settings.slot') + ' ' + (index + 1))
                    }))),
                )
              })))),
        h('div', { className: 'pg-modal-foot', key: 'foot' },
          h('div', {
            className: 'pg-btn pg-btn-text', role: 'button', tabIndex: 0,
            onClick: props.onReset,
            onKeyDown: function (event) {
              if (event.key === 'Enter' || event.key === ' ') props.onReset()
            },
          }, t('settings.reset')),
          h('div', { className: 'pg-spacer' }),
          h('div', {
            className: 'pg-btn pg-btn-text pg-btn-primary', role: 'button', tabIndex: 0,
            onClick: props.onClose,
            onKeyDown: function (event) {
              if (event.key === 'Enter' || event.key === ' ') props.onClose()
            },
          }, t('settings.close'))))

      return reactDom.createPortal(h('div', {
        className: 'pg-backdrop',
        onMouseDown: function (event) {
          if (event.target === event.currentTarget) props.onClose()
        },
      }, h('div', {
        className: 'pg-modal',
        ref: dialogRef,
        tabIndex: -1,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('settings.title'),
      }, rows)), document.body)
    }

    // ── Основной компонент ───────────────────────────────────────────────

    /**
     * Строка-сетка в `sidebar.panellist`.
     * @param props - owner-пропсы ({size, active}) + стандартные пропсы слота + inject-фейс записи.
     * @returns узел сетки либо компактный глиф рейки.
     */
    function PanelsGrid(props) {
      var t = props.pgT
      /** Рейка: сайдбар свёрнут и просит квадрат 18px. */
      var rail = typeof props.size === 'number' && props.size >= 18
      /** Раскладка, прочитанная при монтировании: null — своей ещё нет. */
      var [storedAtMount] = useState(function () {
        return readStored()
      })
      var [layout, setLayout] = useState(function () {
        return storedAtMount === null
          ? normalizeLayout(null, DEFAULTS)
          : normalizeLayout(storedAtMount, DEFAULTS)
      })
      var [panels, setPanels] = useState(function () {
        return props.pgRead()
      })
      var [editing, setEditing] = useState(false)
      var [settingsOpen, setSettingsOpen] = useState(false)
      var [dragFrom, setDragFrom] = useState(null)
      var [dragOver, setDragOver] = useState(null)

      // Свежие значения для обработчиков без пересоздания колбэков.
      var layoutRef = useRef(layout)
      layoutRef.current = layout
      var placementRef = useRef(null)

      // Список панелей: подписка на мутации слота.
      useEffect(function () {
        return props.pgSubscribe(function () {
          setPanels(props.pgRead())
        })
      }, [])

      // Дефолты хоста — только если своей раскладки ещё нет.
      useEffect(function () {
        if (storedAtMount !== null) return undefined
        var alive = true
        fetch(ROUTE_CONFIG, { cache: 'no-store', headers: { accept: 'application/json' } })
          .then(function (response) {
            return response.ok ? response.json() : null
          })
          .then(function (payload) {
            if (!alive || payload === null || typeof payload !== 'object') return
            if (payload.config === undefined || payload.config === null) return
            setLayout(function (prev) {
              var merged = normalizeLayout(payload.config, prev)
              merged.slots = prev.slots
              merged.pool = prev.pool
              return merged
            })
          })
          .catch(function () { /* маршрута нет — живём на встроенных дефолтах */ })
        return function () {
          alive = false
        }
      }, [])

      var placement = useMemo(function () {
        return computePlacement(layout, panels)
      }, [layout, panels])
      // Правки слотов идут по ЭФФЕКТИВНОЙ раскладке (авторазмещение включено), а
      // не по сырому layout.slots: иначе перетаскивание авторазмещённой плитки
      // меняло бы местами два null и не делало ничего.
      placementRef.current = placement

      var panelById = useMemo(function () {
        var map = {}
        for (var i = 0; i < panels.length; i++) map[panels[i].id] = panels[i]
        return map
      }, [panels])

      // Общие пропсы, которые renderer уже передал нам: их получает глиф панели.
      var forward = useMemo(function () {
        var skip = {
          size: true, active: true, children: true, key: true, ref: true,
          pgRead: true, pgSubscribe: true, pgSelect: true, pgExpand: true,
          pgT: true, pgTranslate: true,
        }
        var out = {}
        for (var key in props) {
          if (skip[key] === true) continue
          if (key.slice(0, 2) === 'pg') continue
          out[key] = props[key]
        }
        return out
      }, [props])

      /**
       * Сохранить раскладку в state и localStorage.
       * @param mutate - функция правки черновика раскладки.
       */
      function commit(mutate) {
        setLayout(function (prev) {
          var effective = placementRef.current !== null ? placementRef.current.cells : prev.slots
          var draft = {
            cols: prev.cols, rows: prev.rows, cell: prev.cell, gap: prev.gap,
            showLabels: prev.showLabels, compact: prev.compact,
            hideNewSession: prev.hideNewSession === true,
            hideUnplaced: prev.hideUnplaced === true,
            unplacedWidth: prev.unplacedWidth,
            unplacedHeight: prev.unplacedHeight,
            unplacedIcon: prev.unplacedIcon,
            slots: effective.slice(), pool: prev.pool.slice(),
          }
          mutate(draft)
          var next = normalizeLayout(draft, prev)
          writeStored(next)
          return next
        })
      }

      /**
       * Применить правку из панели настроек.
       * @param patch - частичный патч раскладки.
       */
      function changeLayout(patch) {
        var next = {}
        for (var key in patch) if (Object.prototype.hasOwnProperty.call(patch, key)) next[key] = patch[key]
        if (next.cols !== undefined) next.cols = clampInt(next.cols, LIMITS.cols, layoutRef.current.cols)
        if (next.rows !== undefined) next.rows = clampInt(next.rows, LIMITS.rows, layoutRef.current.rows)
        if (next.cell !== undefined) next.cell = clampInt(next.cell, LIMITS.cell, layoutRef.current.cell)
        if (next.gap !== undefined) next.gap = clampInt(next.gap, LIMITS.gap, layoutRef.current.gap)
        if (next.unplacedWidth !== undefined) next.unplacedWidth = clampInt(next.unplacedWidth, LIMITS.unplacedWidth, layoutRef.current.unplacedWidth)
        if (next.unplacedHeight !== undefined) next.unplacedHeight = clampInt(next.unplacedHeight, LIMITS.unplacedHeight, layoutRef.current.unplacedHeight)
        if (next.unplacedIcon !== undefined) next.unplacedIcon = clampInt(next.unplacedIcon, LIMITS.unplacedIcon, layoutRef.current.unplacedIcon)
        commit(function (draft) {
          for (var key2 in next) if (Object.prototype.hasOwnProperty.call(next, key2)) draft[key2] = next[key2]
        })
      }

      /**
       * Переставить содержимое слотов (drag & drop).
       * @param target - индекс целевого слота.
       */
      function dropOn(target) {
        var from = dragFrom
        setDragFrom(null)
        setDragOver(null)
        if (from === null) return
        commit(function (draft) {
          if (from.kind === 'cell') {
            var moved = draft.slots[from.index]
            draft.slots[from.index] = draft.slots[target]
            draft.slots[target] = moved
            return
          }
          var id = from.id
          var displaced = draft.slots[target]
          draft.slots[target] = id
          draft.pool = draft.pool.filter(function (value) { return value !== id })
          if (displaced !== null && displaced !== undefined) {
            // Вытесненная панель уходит на свободный слот, иначе — вне сетки.
            var free = -1
            for (var i = 0; i < draft.slots.length; i++) {
              if (i !== target && draft.slots[i] === null) {
                free = i
                break
              }
            }
            if (free === -1) draft.pool = draft.pool.concat([displaced])
            else draft.slots[free] = displaced
          }
        })
      }

      /**
       * Убрать панель из сетки.
       * @param index - индекс слота.
       */
      function unplace(index) {
        commit(function (draft) {
          var id = draft.slots[index]
          if (id === null) return
          draft.slots[index] = null
          if (draft.pool.indexOf(id) === -1) draft.pool = draft.pool.concat([id])
        })
      }

      /**
       * Разместить панель в слоте из панели настроек.
       * @param id - id панели.
       * @param slot - индекс слота либо null.
       */
      function placePanel(id, slot) {
        commit(function (draft) {
          draft.pool = draft.pool.filter(function (value) { return value !== id })
          for (var i = 0; i < draft.slots.length; i++) if (draft.slots[i] === id) draft.slots[i] = null
          if (slot === null) {
            draft.pool = draft.pool.concat([id])
            return
          }
          if (slot < 0 || slot >= draft.slots.length) return
          var displaced = draft.slots[slot]
          draft.slots[slot] = id
          if (displaced !== null && displaced !== undefined && displaced !== id) {
            draft.pool = draft.pool.concat([displaced])
          }
        })
      }

      /** Сбросить раскладку к дефолтам. */
      function resetLayout() {
        commit(function (draft) {
          draft.cols = DEFAULTS.cols
          draft.rows = DEFAULTS.rows
          draft.cell = DEFAULTS.cell
          draft.gap = DEFAULTS.gap
          draft.showLabels = DEFAULTS.showLabels
          draft.compact = DEFAULTS.compact
          draft.hideNewSession = DEFAULTS.hideNewSession
          draft.hideUnplaced = DEFAULTS.hideUnplaced
          draft.unplacedWidth = DEFAULTS.unplacedWidth
          draft.unplacedHeight = DEFAULTS.unplacedHeight
          draft.unplacedIcon = DEFAULTS.unplacedIcon
          var count = DEFAULTS.cols * DEFAULTS.rows
          var slots = []
          for (var i = 0; i < count; i++) slots.push(null)
          draft.slots = slots
          draft.pool = []
        })
      }

      /**
       * Захват ручки размера: правый край — колонки, нижний — ряды.
       * @param axis - 'cols' | 'rows'.
       * @param event - pointerdown.
       */
      function startResize(axis, event) {
        event.preventDefault()
        event.stopPropagation()
        var node = event.currentTarget
        var grid = node.parentElement
        var startX = event.clientX
        var startY = event.clientY
        var startCols = layoutRef.current.cols
        var startRows = layoutRef.current.rows
        var gap = layoutRef.current.gap
        var width = grid !== null && typeof grid.getBoundingClientRect === 'function'
          ? grid.getBoundingClientRect().width
          : 0
        var unit = startCols > 0 ? (width - gap * (startCols - 1)) / startCols + gap : 0
        if (typeof node.setPointerCapture === 'function') {
          try {
            node.setPointerCapture(event.pointerId)
          } catch (error) { /* без capture тоже работает */ }
        }
        function onMove(moveEvent) {
          moveEvent.preventDefault()
          moveEvent.stopPropagation()
          if (axis === 'cols') {
            if (unit <= 0) return
            var cols = Math.round(startCols + (moveEvent.clientX - startX) / unit)
            changeLayout({ cols: cols })
          } else {
            var step = layoutRef.current.cell + gap
            var rows = Math.round(startRows + (moveEvent.clientY - startY) / step)
            changeLayout({ rows: rows })
          }
        }
        function onUp(upEvent) {
          upEvent.stopPropagation()
          window.removeEventListener('pointermove', onMove, true)
          window.removeEventListener('pointerup', onUp, true)
        }
        window.addEventListener('pointermove', onMove, true)
        window.addEventListener('pointerup', onUp, true)
      }

      // ── Рейка: компактный глиф, разворачивающий сайдбар ──
      if (rail) {
        var railProps = {
          className: 'pg-rail',
          role: 'button',
          tabIndex: 0,
          title: t('grid.title'),
          'aria-label': t('grid.title'),
          onClick: function (event) {
            event.stopPropagation()
            event.preventDefault()
            props.pgExpand()
          },
          onKeyDown: function (event) {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            event.stopPropagation()
            props.pgExpand()
          },
        }
        // Маркер режима рейки: по нему структурные правила CSS не применяются.
        railProps[ROOT_ATTR] = 'rail'
        return h('span', railProps, h(PgGridGlyph, {
          size: typeof props.size === 'number' ? props.size : 18,
        }))
      }

      /**
       * Сколько слотов показывать. Вне edit-режима при `compact` хвост пустых
       * рядов не рисуется — иначе сетка занимает столько же вертикали, сколько
       * занимал штатный список, и смысл плагина пропадает. Полный канавас X×Y
       * виден в edit-режиме (там же ручки размера) и при `compact: false`.
       */
      var visibleCount = placement.cells.length
      if (editing !== true && layout.compact === true) {
        var lastFilled = -1
        for (var scan = 0; scan < placement.cells.length; scan++) {
          if (placement.cells[scan] !== null) lastFilled = scan
        }
        var usedRows = Math.floor(lastFilled / layout.cols) + 1
        if (usedRows < 1) usedRows = 1
        visibleCount = usedRows * layout.cols
      }

      // ── Сетка ──
      var cells = []
      for (var index = 0; index < visibleCount; index++) {
        var id = placement.cells[index]
        if (id === null) {
          cells.push(h(EmptySlot, {
            key: 'e' + index,
            index: index,
            editing: editing,
            dropTarget: dragOver === index,
            t: t,
            onDragOver: setDragOver,
            onDrop: dropOn,
          }))
          continue
        }
        var panel = panelById[id]
        if (panel === undefined) {
          cells.push(h(EmptySlot, {
            key: 'e' + index, index: index, editing: editing,
            dropTarget: dragOver === index, t: t,
            onDragOver: setDragOver, onDrop: dropOn,
          }))
          continue
        }
        cells.push(h(Tile, {
          key: 't' + index,
          index: index,
          panel: panel,
          editing: editing,
          showLabels: layout.showLabels,
          size: 16,
          dragging: dragFrom !== null && dragFrom.kind === 'cell' && dragFrom.index === index,
          dropTarget: dragOver === index,
          usePanelInfo: props.usePanelInfo,
          forward: forward,
          translate: props.pgTranslate,
          t: t,
          onSelect: props.pgSelect,
          onUnplace: unplace,
          onDragStart: function (from) { setDragFrom({ kind: 'cell', index: from }) },
          onDragOver: setDragOver,
          onDrop: dropOn,
          onDragEnd: function () { setDragFrom(null); setDragOver(null) },
        }))
      }

      /**
       * Чипы неразмещённых панелей. Настройка `hideUnplaced` гасит их вне
       * edit-режима — как `compact` гасит пустые ряды: в режиме раскладки чип
       * нужен, иначе панель из него не вытащить перетаскиванием.
       */
      var hideOverflow = layout.hideUnplaced === true && editing !== true
      var overflow = placement.overflow.length === 0 || hideOverflow ? null : h('div', {
        className: 'pg-overflow',
        title: t('grid.overflow'),
        style: {
          '--pg-up-w': layout.unplacedWidth + 'px',
          '--pg-up-h': layout.unplacedHeight + 'px',
        },
      }, placement.overflow.map(function (item) {
        return h('div', {
          key: item.id,
          className: 'pg-chip',
          role: 'button',
          tabIndex: 0,
          title: item.label,
          draggable: editing,
          onClick: function (event) {
            event.stopPropagation()
            props.pgSelect(item.id)
          },
          onDragStart: editing ? function (event) {
            event.stopPropagation()
            try {
              event.dataTransfer.setData('text/plain', item.id)
              event.dataTransfer.effectAllowed = 'move'
            } catch (error) { /* см. Tile */ }
            setDragFrom({ kind: 'pool', id: item.id })
          } : undefined,
          onDragEnd: editing ? function (event) {
            event.stopPropagation()
            setDragFrom(null)
            setDragOver(null)
          } : undefined,
        }, h(Glyph, {
          panel: item, size: layout.unplacedIcon, active: false, forward: forward, translate: props.pgTranslate,
        }))
      }))

      var gridStyle = {
        '--pg-cols': String(layout.cols),
        '--pg-cell': layout.cell + 'px',
        '--pg-gap': layout.gap + 'px',
      }

      var rootProps = {
        className: 'pg-root',
        'data-pg-editing': editing ? 'true' : undefined,
        /**
         * Клики внутри сетки (щели, пустые слоты, элементы управления) не должны
         * всплывать до штатной строки-кнопки: её onClick выбирает панель
         * `panels-grid`, которой не существует.
         */
        onClick: function (event) {
          event.stopPropagation()
        },
      }
      rootProps[ROOT_ATTR] = 'grid'
      /**
       * Гейт настройки «убрать New Session»: атрибут ставится только в режиме
       * сетки, поэтому структурное правило ниже не может погасить иконку в
       * рейке (`data-pg-root="rail"`), где она — единственный клик «новая
       * сессия».
       */
      if (layout.hideNewSession === true) rootProps['data-pg-hide-new'] = 'true'

      return h('div', rootProps, [
        h('div', { className: 'pg-main', key: 'main' },
          h('div', {
            className: 'pg-grid',
            style: gridStyle,
            onDragOver: editing ? function (event) {
              event.preventDefault()
              if (event.dataTransfer !== undefined && event.dataTransfer !== null) {
                event.dataTransfer.dropEffect = 'move'
              }
            } : undefined,
            onDrop: editing ? function (event) {
              event.preventDefault()
            } : undefined,
          }, cells),
          overflow,
          editing ? h('div', {
            key: 'hcol',
            className: 'pg-handle pg-handle-col',
            title: t('grid.resizeCols'),
            onPointerDown: function (event) { startResize('cols', event) },
          }, h('span', { className: 'pg-handle-grip' })) : null,
          editing ? h('div', {
            key: 'hrow',
            className: 'pg-handle pg-handle-row',
            title: t('grid.resizeRows'),
            onPointerDown: function (event) { startResize('rows', event) },
          }, h('span', { className: 'pg-handle-grip' })) : null),
        h('div', { className: 'pg-controls', key: 'controls' },
          h('div', {
            className: 'pg-btn',
            role: 'button',
            tabIndex: 0,
            title: t(editing ? 'grid.done' : 'grid.edit'),
            'aria-label': t(editing ? 'grid.done' : 'grid.edit'),
            'aria-pressed': editing ? 'true' : 'false',
            'data-pg-on': editing ? 'true' : undefined,
            onClick: function (event) {
              event.stopPropagation()
              setEditing(function (prev) { return prev !== true })
            },
            onKeyDown: function (event) {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              event.stopPropagation()
              setEditing(function (prev) { return prev !== true })
            },
          }, h(PgIcon, { name: 'edit', size: 13 })),
          h('div', {
            className: 'pg-btn',
            role: 'button',
            tabIndex: 0,
            title: t('grid.settings'),
            'aria-label': t('grid.settings'),
            onClick: function (event) {
              event.stopPropagation()
              setSettingsOpen(true)
            },
            onKeyDown: function (event) {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              event.stopPropagation()
              setSettingsOpen(true)
            },
          }, h(PgIcon, { name: 'tune', size: 13 }))),
        settingsOpen ? h(SettingsDialog, {
          key: 'settings',
          layout: layout,
          panels: panels,
          cells: placement.cells,
          t: t,
          onChange: changeLayout,
          onPlace: placePanel,
          onReset: resetLayout,
          onClose: function () { setSettingsOpen(false) },
        }) : null,
      ])
    }

    // ── Стили ────────────────────────────────────────────────────────────

    /**
     * Таблица стилей плагина. Начало таблицы — структурные правила. Четыре
     * `nav:has(…)` прячут нативные строки списка панелей, пока наша сетка в
     * режиме `grid`, и отдают ей ширину строки; опора — тег nav, структура
     * «строка-кнопка — прямой ребёнок списка» и наш собственный атрибут.
     * Пятое гасит штатную кнопку «New Session» — но только когда наша запись
     * стоит в режиме сетки и настройка включена (`data-pg-hide-new`), поэтому
     * иконка в рейке остаётся. Опора та же: публичный атрибут слота сайдбара
     * (`div[data-slot="sidebar"]`), структура «кнопка перед nav» и наш атрибут.
     * Hashed-классов и имён чужих плагинов здесь нет.
     *
     * Вторая строка держит `display` нашей строки жёстко: чужая запись панели
     * может прятать «любую кнопку со своим глифом», пока ей нечего показывать,
     * а наш глиф-релей как раз несёт иконку такой записи внутри сетки. Без
     * `!important` одна чужая строка `display:none` гасит всю сетку целиком.
     */
    var CSS = [
      'nav:has(> button [data-pg-root="grid"]) > button:not(:has([data-pg-root="grid"])){display:none !important}',
      'nav:has(> button [data-pg-root="grid"]) > button:has([data-pg-root="grid"]){display:flex !important;align-items:stretch}',
      'nav:has(> button [data-pg-root="grid"]) > button:has([data-pg-root="grid"]) > span:has([data-pg-root="grid"]){flex:1 1 auto;width:100%;min-width:0}',
      'nav:has(> button [data-pg-root="grid"]) > button:has([data-pg-root="grid"]) > span:not(:has([data-pg-root="grid"])){display:none}',
      'div[data-slot="sidebar"]:has([data-pg-root="grid"][data-pg-hide-new="true"]) > div > button:has(+ nav){display:none !important}',
      '[data-pg-root]{box-sizing:border-box;font:inherit;font-size:12px;color:var(--dsw-alias-label-primary)}',
      '.pg-root{display:flex;align-items:center;gap:6px;width:100%;min-width:0}',
      '.pg-rail{display:inline-flex;align-items:center;justify-content:center;color:inherit;cursor:pointer}',
      '.pg-main{position:relative;flex:1 1 auto;min-width:0}',
      '.pg-grid{display:grid;grid-template-columns:repeat(var(--pg-cols,2),minmax(0,1fr));grid-auto-rows:var(--pg-cell,34px);gap:var(--pg-gap,4px)}',
      '.pg-tile{box-sizing:border-box;position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;gap:5px;min-width:0;padding:0 4px;border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.pg-tile:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.pg-tile:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:-1px}',
      '.pg-tile[data-pg-active="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l3)}',
      '.pg-tile[data-pg-drag="true"]{opacity:.4}',
      '.pg-empty{border-color:transparent;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:default}',
      '.pg-root[data-pg-editing="true"] .pg-empty{border-style:dashed;border-color:var(--dsw-alias-border-l3)}',
      '.pg-drop{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 1px var(--dsw-alias-brand-primary) inset}',
      '.pg-tile-text{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:11px}',
      '.pg-mono{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:4px;background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));font-size:9px;font-weight:600;flex:none}',
      '.pg-remove{position:absolute;top:-4px;right:-4px;width:14px;height:14px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1));border:.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.pg-remove:hover{color:var(--dsw-alias-state-error-primary)}',
      '.pg-overflow{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}',
      '.pg-chip{box-sizing:border-box;width:var(--pg-up-w,26px);height:var(--pg-up-h,22px);display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:0;border:.5px dashed var(--dsw-alias-border-l2);border-radius:6px;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.pg-chip:hover{color:var(--dsw-alias-label-primary)}',
      '.pg-controls{flex:none;display:flex;flex-direction:column;gap:3px}',
      '.pg-btn{box-sizing:border-box;width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;border:.5px solid var(--dsw-alias-border-l2);border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.pg-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.pg-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:1px}',
      '.pg-btn[data-pg-on="true"]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}',
      '.pg-handle{position:absolute;z-index:3;display:flex;align-items:center;justify-content:center}',
      '.pg-handle-col{top:2px;bottom:2px;right:-4px;width:8px;cursor:col-resize}',
      '.pg-handle-row{left:2px;right:2px;bottom:-4px;height:8px;cursor:row-resize}',
      '.pg-handle-grip{background:var(--dsw-alias-border-l3);border-radius:3px}',
      '.pg-handle-col .pg-handle-grip{width:3px;height:100%}',
      '.pg-handle-row .pg-handle-grip{height:3px;width:100%}',
      '.pg-handle:hover .pg-handle-grip{background:var(--dsw-alias-brand-primary)}',
      '.pg-backdrop{position:fixed;inset:0;z-index:1100;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,#000 34%,transparent)}',
      '.pg-modal{box-sizing:border-box;width:min(540px,calc(100vw - 28px));max-height:min(82vh,660px);display:flex;flex-direction:column;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;box-shadow:0 16px 48px #00000059;font-size:13px;outline:none}',
      '.pg-modal-head{display:flex;align-items:flex-start;gap:12px;padding:16px 16px 10px;border-bottom:.5px solid var(--dsw-alias-border-l1)}',
      '.pg-modal-title{font-size:15px;font-weight:600}',
      '.pg-modal-sub{color:var(--dsw-alias-label-secondary);font-size:12px;margin-top:2px;line-height:1.5}',
      '.pg-modal-body{padding:12px 16px;overflow:auto;min-height:0}',
      '.pg-modal-foot{display:flex;align-items:center;gap:8px;padding:12px 16px;border-top:.5px solid var(--dsw-alias-border-l1)}',
      '.pg-spacer{flex:1 1 auto}',
      '.pg-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 14px}',
      '.pg-row{display:flex;align-items:center;gap:10px;padding:5px 0;min-width:0}',
      '.pg-row-label{flex:1 1 auto;min-width:0;color:var(--dsw-alias-label-secondary)}',
      '.pg-row-switch{margin-top:2px}',
      '.pg-input{box-sizing:border-box;width:74px;font:inherit;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;padding:4px 8px;outline:none}',
      '.pg-input:focus-visible{border-color:var(--dsw-alias-brand-primary)}',
      '.pg-switch{box-sizing:border-box;width:34px;height:18px;flex:none;border-radius:999px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);cursor:pointer;padding:1px;display:flex;align-items:center}',
      '.pg-switch[data-pg-on="true"]{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}',
      '.pg-switch-knob{width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-label-primary);transition:transform .12s ease-in-out}',
      '.pg-switch[data-pg-on="true"] .pg-switch-knob{transform:translateX(16px);background:var(--dsw-alias-bg-base)}',
      '.pg-section{margin-top:14px;border-top:.5px solid var(--dsw-alias-border-l1);padding-top:12px}',
      '.pg-section-head{display:flex;align-items:baseline;gap:10px;font-weight:600}',
      '.pg-muted{color:var(--dsw-alias-label-secondary);font-size:12px}',
      '.pg-hint{margin-top:3px;line-height:1.5}',
      '.pg-place-list{margin-top:8px;display:flex;flex-direction:column;gap:5px}',
      '.pg-place-row{display:flex;align-items:center;gap:10px;min-width:0}',
      '.pg-place-name{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
      '.pg-select{font:inherit;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;padding:3px 8px;max-width:190px;cursor:pointer}',
      '.pg-btn-text{width:auto;height:26px;padding:0 12px;border-radius:6px;font-size:12px;color:var(--dsw-alias-label-primary)}',
      '.pg-btn-primary{background:var(--dsw-alias-button-primary-fill);border-color:transparent}',
    ].join('\n')

    // ── Плагин ───────────────────────────────────────────────────────────

    exports.name = 'panels-grid'

    /**
     * slots — реестр записей и подписка; layout — выбор основной панели по
     * клику плитки; locale — словари и fallback-цепочка (`en` обязателен).
     */
    exports.inject = ['slots', 'layout', 'locale']

    /**
     * @param ctx - клиентский контекст плагина.
     */
    exports.apply = function (ctx) {
      var t = ctx.locale.bind(NS)
      ctx.effect(function () {
        return ctx.locale.register(NS, 'en', en)
      }, 'panels-grid: en dictionary')
      ctx.effect(function () {
        return ctx.locale.register(NS, 'ru', ru)
      }, 'panels-grid: ru dictionary')
      ctx.effect(function () {
        return ctx.locale.register(NS, 'zh', zh)
      }, 'panels-grid: zh dictionary')

      ctx.slots.inject(SLOT, function () {
        return ctx.slots.register({
          name: SLOT,
          id: PANEL_ID,
          /** Первая строка списка: сетка сверху, нативные строки скрыты. */
          order: -1000,
          locale: NS,
          label: function () {
            return t('grid.title')
          },
          /**
           * Бизнес-фейс записи: чтение панелей и подписка на слот, выбор панели,
           * разворот сайдбара и словарь — всё через замыкание на ctx, потому что
           * компонент не имеет собственного ctx.
           */
          inject: function () {
            return {
              /** Список панелей сайдбара (без нашей записи). */
              pgRead: function () {
                return readPanels(ctx)
              },
              /** Подписка на изменения слота. */
              pgSubscribe: function (listener) {
                return ctx.slots.subscribe(SLOT, listener)
              },
              /**
               * Открыть панель в основной колонке. Повторный клик по уже
               * открытой панели возвращает беседу: `activePanelId = null` —
               * это и есть «обратно, где был».
               */
              pgSelect: function (id) {
                var active = activePanelIdOf(ctx)
                ctx.layout.selectPanel(active !== undefined && active === id ? null : id)
              },
              /** Развернуть свёрнутый сайдбар. */
              pgExpand: function () {
                ctx.layout.toggleSidebar()
              },
              /** Словарь плагина. */
              pgT: function (key) {
                var value = t(key)
                return typeof value === 'string' && value.length > 0 ? value : key
              },
              /** `t` в namespace конкретной записи — для relay-рендера её глифа. */
              pgTranslate: function (locale) {
                if (typeof locale !== 'string' || locale.length === 0) return null
                try {
                  return ctx.locale.bind(locale)
                } catch (error) {
                  return null
                }
              },
            }
          },
        }, PanelsGrid)
      })

      // Стили живут, пока жива запись плагина.
      ctx.effect(function () {
        var node = document.createElement('style')
        node.setAttribute('data-plugin', 'panels-grid')
        node.textContent = CSS
        document.head.appendChild(node)
        return function () {
          if (node.parentNode !== null) node.parentNode.removeChild(node)
        }
      }, 'panels-grid: styles')
    }

    return module.exports
  },
})
