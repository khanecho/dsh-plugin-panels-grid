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
 *  · Штатный сайдбар рисует по одной строке на запись, а глиф панели рендерит
 *    сам: `renderSlot('sidebar.panellist', {size, active}, {only: id})`. Наша
 *    сетка живёт внутри глифа НАШЕЙ строки.
 *  · СТРОКА С 0.2.2. До 0.2.2 строка-кнопка (`button.panelRow`) была ПРЯМЫМ
 *    ребёнком списка: `nav > button > span.panelGlyph > наш маркер`. С 0.2.2
 *    строку обернули в `div`, а рядом с кнопкой положили кнопку «открепить»:
 *    `nav > div > button.panelRow > span.panelGlyph`, `nav > div >
 *    button.panelUnpin`. Поэтому правила больше не говорят `> button`: они
 *    спрашивают структуру от нашего маркера — «прямой ребёнок `nav` без маркера
 *    внутри» скрыт, «прямой ребёнок с маркером» растянут, а строка-кнопка и её
 *    глиф ищутся в любом месте внутри нашего ребёнка (комбинатор потомка).
 *  · `.panelRow` имеет только `min-height:36px`, а `.panelGlyph` не имеет
 *    фиксированных размеров — поэтому наш компонент получает реальное место в
 *    раскладке и раздвигает строку (список `flex:none`, колонка `flex:column`).
 *    В 0.2.2 у строки появился `padding-right:38px` под кнопку «открепить» —
 *    его мы снимаем своей строке, иначе глифу достаётся не вся ширина.
 *  · Нативные строки-соседи скрываются CSS-правилом от НАШЕГО маркера
 *    (`nav:has([data-pg-root="grid"]) > :not(:has([data-pg-root="grid"]))`):
 *    ни одного hashed-класса и ни одного имени чужого плагина здесь нет —
 *    опора только на тег `nav`, на структуру «прямой ребёнок списка» и на
 *    собственный атрибут. Если штатная разметка изменится, правило просто
 *    перестанет совпадать: нативные строки вернутся рядом с сеткой (заметная
 *    деградация, но не поломка — ничего лишнего не прячется).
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
 *  · Строка в `sidebar.panellist`: сетка X×Y, справа — кнопки edit, settings и
 *    трей, по краям — ручки изменения размера (правый край → колонки, нижний → ряды).
 *  · Edit-режим: плитки перетаскиваются (HTML5 DnD), пустой слот принимает
 *    плитку, у занятой плитки появляется «×» (убрать панель из сетки).
 *  · ТРЕЙ. Всё, что не поместилось в сетку (панель снята «×»-ом, выбрана как
 *    «не размещена» или просто не влезла в слоты), уезжает в трей — отдельную
 *    поверхность с собственной сеткой (`trayCols`/`trayCell`/`trayGap`,
 *    `trayRows` — предел видимых рядов, дальше прокрутка). Открывает её
 *    отдельная кнопка в колонке управления (со счётчиком на бейдже); когда
 *    трей пуст, кнопки нет. Панель трея — портал в `document.body` с
 *    `position:fixed` (сайдбар режет `overflow:hidden`, портал это обходит) и
 *    координатами от строки списка панелей: она встаёт ПОВЕРХ сайдбара — по его
 *    ширине, ниже своей строки — и НЕ закрывает сайдбар целиком: высота не
 *    задана, она складывается из содержимого (шапка + ряды сетки) и упирается
 *    только в край окна. Закрывается повторным кликом по кнопке, кликом мимо
 *    панели, Escape и выбором панели.
 *  · Панель настроек (портал в document.body): колонки/ряды/высота ячейки/зазор/
 *    подписи, категория «Трей» (её колонки, предел рядов, высота ячейки, зазор),
 *    размещение каждой панели по слотам, сброс раскладки.
 *  · В свёрнутом сайдбаре (rail) рисуется компактный глиф: клик разворачивает
 *    сайдбар, нативные иконки в рейке остаются на месте.
 *  · Настройка «убрать New Session»: гасит штатную кнопку создания сессии
 *    структурным правилом от НАШЕГО атрибута
 *    (`div[data-slot="sidebar"] > div > button:has(+ nav)`). Кнопка живёт не в
 *    слоте, а прямо в сайдбаре, поэтому убрать её можно только CSS. В рейке
 *    гейт не совпадает (наша запись там в режиме `rail`) — иконка остаётся,
 *    иначе в свёрнутом сайдбаре пропал бы единственный клик «новая сессия».
 *  · ПРИЖАТАЯ СЕТКА (`pinGrid`, по умолчанию включено). С 0.2.2 ядро кладёт
 *    навигацию и регион workspace'ов в ОДНУ секцию прокрутки
 *    (`data-sidebar-scrollport`, `overflow-y:auto`): регион занимает ровно один
 *    экран (`100cqh` контейнера-секции), поэтому при заполненной сетке секция
 *    переполняется на высоту сетки и прокручивается — список панелей уезжает
 *    вверх, чтобы список workspace'ов стал виден целиком. Для сетки это лишнее:
 *    она компактна и всегда должна быть на месте (не поместившиеся панели и так
 *    уезжают в трей). Настройка делает так, что прокручивать нечего:
 *      – наша строка получает высоту занятой полосы (`--pg-grid-extent`),
 *      – регион workspace'ов — остаток секции (`calc(100cqh - полоса)`), поэтому
 *        сумма содержимого равна высоте секции и `scrollTop` остаётся нулём;
 *      – точка отсчёта `100cqh` переносится на сам регион (`container-type:size`):
 *        вложенные секции (ядро, сторонние плагины) считают себя от `100cqh`
 *        ближайшего контейнера, и без переноса они остаются ростом в полный
 *        экран и обрезаются родителем, вместо того чтобы сжаться по остатку.
 *    Список workspace'ов скроллится СВОИМ скроллером, как и раньше, — полоса
 *    сетки просто перестаёт участвовать в чужой прокрутке. Штатный механизм
 *    ядра не отключается: если сетка выше секции (остатку остаётся меньше
 *    `MIN_REGION`), режим не включается и всё работает как раньше.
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
    /** Ключ состояния секций панели настроек (только UI, в раскладку не пишется). */
    var UI_KEY = 'dsh-panels-grid.ui.v1'
    /** Атрибут корня: `grid` — сетка (нативные строки скрыты), `rail` — рейка. */
    var ROOT_ATTR = 'data-pg-root'
    /** Маршрут дефолтов на хосте. */
    var ROUTE_CONFIG = '/panels-grid/config'

    /** Встроенные дефолты: сетка 2×5 и трей в 4 колонки (совпадают с Config host-половины). */
    var DEFAULTS = {
      cols: 2, rows: 5, cell: 34, gap: 4, insetTop: 5, insetBottom: 5,
      // Зазоры колонки управления справа от сетки: между кнопками, до сетки
      // слева и до правой стенки сайдбара.
      ctrlGap: 4, ctrlGapLeft: 6, ctrlGapRight: 0,
      glowPad: 6, glowStrength: 100,
      showLabels: false, wrapLabels: false, compact: true, hideNewSession: false, pinGrid: true,
      trayCols: 4, trayRows: 4, trayCell: 30, trayGap: 4,
      alignX: 'center', alignY: 'center',
      labelFont: 11, glyphSize: 16, lockSizes: false,
    }
    /**
     * Выравнивание содержимого плитки — два закрытых списка. Оси названы по
     * смыслу, а не по CSS: `alignX` двигает пару «глиф + подпись» по строке,
     * `alignY` — по высоте ряда (поэтому у вертикали верх/центр/низ, а не
     * лево/право: вертикально «слева» не значит ничего).
     */
    var ALIGN_X = ['left', 'center', 'right']
    var ALIGN_Y = ['top', 'center', 'bottom']
    /** Значения для CSS: пишутся переменными на корень (и на панель трея). */
    var JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' }
    var ALIGN_ITEMS = { top: 'flex-start', center: 'center', bottom: 'flex-end' }
    /**
     * Строка подписи: 11px при межстрочном 1.15. Из этого числа считается,
     * сколько строк реально влезает в ряд, — перенос включается не «на глаз»,
     * а по высоте ряда: в 22px помещается одна строка, в 34px — две, в 72px —
     * пять. Меньше одной строки не бывает: тогда работает обычное многоточие.
     */
    var LABEL_LINE_RATIO = 1.15
    /**
     * Сколько строк подписи влезает в ряд высотой `cell` при кегле `font`.
     * Кегль входит в расчёт: крупный текст переносится на меньшее число строк,
     * иначе `line-clamp` съел бы строку, которая физически не влезает.
     * @param cell - высота ряда в px.
     * @param font - размер шрифта подписи в px.
     * @returns целое число строк, не меньше одной.
     */
    function labelLines(cell, font) {
      var size = typeof font === 'number' && font > 0 ? font : 11
      var line = size * LABEL_LINE_RATIO
      var lines = Math.floor(((typeof cell === 'number' ? cell : 0) - 1) / line)
      return lines < 1 ? 1 : lines
    }
    /** Пределы размеров: зеркало LIMITS из lib/index.js. */
    var LIMITS = {
      cols: [1, 8], rows: [1, 12], cell: [22, 72], gap: [0, 12],
      ctrlGap: [0, 12], ctrlGapLeft: [0, 24], ctrlGapRight: [0, 24],
      insetTop: [0, 32], insetBottom: [0, 32], glowPad: [0, 16], glowStrength: [0, 400],
      trayCols: [1, 6], trayRows: [1, 12], trayCell: [22, 72], trayGap: [0, 12],
      labelFont: [8, 20], glyphSize: [12, 28],
    }
    /**
     * Сколько вертикали обязано остаться списку workspace'ов, чтобы прижатие
     * включилось. Меньше — сетка выше секции, и тогда честнее оставить штатную
     * прокрутку ядра: иначе список workspace'ов схлопнулся бы в щель.
     */
    var MIN_REGION = 96
    /**
     * Сколько блок вправе опуститься ниже своего естественного места сверх
     * запрошенного `insetTop`. Ограничивает ущерб от неверного замера: без
     * него ошибка (например, измерение на прокрученной секции) уводила сетку
     * вниз на сотни пикселей и над ней оставалась пустота.
     */
    var MAX_DROP = 24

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
      'grid.tray': 'Panels tray',
      'grid.trayClose': 'Close tray',
      'settings.title': 'Panels grid',
      'settings.subtitle': 'Arrange the sidebar panel buttons into a grid.',
      'settings.cols': 'Columns',
      'settings.rows': 'Rows',
      'settings.cell': 'Row height (px)',
      'settings.gap': 'Gap (px)',
      'settings.alignX': 'Horizontal',
      'settings.alignY': 'Vertical',
      'settings.alignLeft': 'Left',
      'settings.alignCenter': 'Center',
      'settings.alignRight': 'Right',
      'settings.alignTop': 'Top',
      'settings.alignMiddle': 'Middle',
      'settings.alignBottom': 'Bottom',
      'settings.labels': 'Show labels',
      'settings.wrapLabels': 'Wrap labels',
      'settings.wrapLabelsHint': 'A label takes as many lines as the row height fits; the rest ends with an ellipsis.',
      'settings.labelFont': 'Text size (px)',
      'settings.glyphSize': 'Icon size (px)',
      'settings.lockSizes': 'Link sizes',
      'settings.lockSizesHint': 'Changes move together: +1 to one size is +1 to the other, so the gap between them stays as you set it.',
      'settings.compact': 'Hide empty rows',
      'settings.hideNewSession': 'Hide “New Session”',
      'settings.hideNewSessionHint': 'Frees a row in the expanded sidebar. The collapsed rail keeps its icon; the keyboard shortcut still starts a session.',
      'settings.pinGrid': 'Keep the grid in place',
      'settings.pinGridHint': 'DeepSeek Harness scrolls the panel list away so the workspace list stays reachable. On: the grid stays put and the workspace section takes the rest of the column, scrolling on its own. Skipped when the grid is taller than the sidebar.',
      'settings.placement': 'Placement',
      'settings.placementHint': 'Drag tiles in the sidebar, or pick a slot here.',
      'settings.unplaced': 'Not placed',
      'settings.slot': 'Slot',
      'settings.reset': 'Reset layout',
      'settings.close': 'Close',
      'settings.closeLabel': 'Close settings',
      'settings.used': 'Slots used',
      'settings.spacing': 'Spacing',
      'settings.spacingHint': 'Space above and below the grid block, in px. Equal numbers keep the block centred between the header and the workspace list.',
      'settings.insetTop': 'Above the grid (px)',
      'settings.insetBottom': 'Below the grid (px)',
      'settings.controls': 'Control column',
      'settings.controlsHint': 'The edit, settings and tray buttons to the right of the grid. Three gaps: between the buttons, to the grid on the left, and to the sidebar wall on the right.',
      'settings.ctrlGap': 'Between buttons (px)',
      'settings.ctrlGapLeft': 'Left gap to the grid (px)',
      'settings.ctrlGapRight': 'Right gap to the wall (px)',
      'settings.glowPad': 'Hover glow reach (px)',
      'settings.glowStrength': 'Hover glow brightness (%)',
      'settings.traySection': 'Tray',
      'settings.trayHint': 'Panels that do not fit the grid go to the tray. The tray button beside the grid opens it over the sidebar; its height follows the content.',
      'settings.trayCols': 'Tray columns',
      'settings.trayRows': 'Tray max rows',
      'settings.trayCell': 'Tray row height (px)',
      'settings.trayGap': 'Tray gap (px)',
      'settings.grid': 'Grid',
      'settings.glow': 'Glow',
      'settings.glowHint': 'Hover glow reach and brightness. Presets cover the usual cases; the numbers fine-tune it.',
      'settings.glowOff': 'Off',
      'settings.glowSoft': 'Soft',
      'settings.glowStandard': 'Standard',
      'settings.glowStrong': 'Strong',
      'settings.slotsShort': 'slots',
      'settings.trayShort': 'in tray',
      'settings.equalize': 'Match top',
      'settings.equalizeHint': 'Set the bottom inset equal to the top one.',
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
      'grid.tray': 'Трей панелей',
      'grid.trayClose': 'Закрыть трей',
      'settings.title': 'Сетка панелей',
      'settings.subtitle': 'Разложите кнопки панелей сайдбара по сетке.',
      'settings.cols': 'Колонки',
      'settings.rows': 'Ряды',
      'settings.cell': 'Высота ряда (px)',
      'settings.gap': 'Зазор (px)',
      'settings.alignX': 'Горизонтально',
      'settings.alignY': 'Вертикально',
      'settings.alignLeft': 'Слева',
      'settings.alignCenter': 'По центру',
      'settings.alignRight': 'Справа',
      'settings.alignTop': 'Сверху',
      'settings.alignMiddle': 'По центру',
      'settings.alignBottom': 'Снизу',
      'settings.labels': 'Показывать подписи',
      'settings.wrapLabels': 'Переносить подписи',
      'settings.wrapLabelsHint': 'Подпись занимает столько строк, сколько вмещает высота ряда; остальное обрезается многоточием.',
      'settings.labelFont': 'Размер текста (px)',
      'settings.glyphSize': 'Размер иконки (px)',
      'settings.lockSizes': 'Связать размеры',
      'settings.lockSizesHint': 'Изменения идут вместе: +1 к одному размеру — это +1 к другому, поэтому разница между ними сохраняется.',
      'settings.compact': 'Скрывать пустые ряды',
      'settings.hideNewSession': 'Убрать «New Session»',
      'settings.hideNewSessionHint': 'Освобождает ряд в развёрнутом сайдбаре. В свёрнутой рейке иконка остаётся; горячая клавиша по-прежнему создаёт сессию.',
      'settings.pinGrid': 'Не прокручивать сетку',
      'settings.pinGridHint': 'Ядро прокручивает список панелей вверх, чтобы список workspace\'ов оставался доступен. Включено: сетка стоит на месте, а секция workspace\'ов забирает остаток колонки и прокручивается сама. Не применяется, если сетка выше сайдбара.',
      'settings.placement': 'Размещение',
      'settings.placementHint': 'Перетаскивайте плитки в сайдбаре или выберите слот здесь.',
      'settings.unplaced': 'Не размещена',
      'settings.slot': 'Слот',
      'settings.reset': 'Сбросить раскладку',
      'settings.close': 'Готово',
      'settings.closeLabel': 'Закрыть настройки',
      'settings.used': 'Занято слотов',
      'settings.spacing': 'Отступы',
      'settings.spacingHint': 'Воздух над блоком сетки и под ним, в px. Одинаковые числа держат блок посередине между шапкой и списком workspace\'ов.',
      'settings.insetTop': 'Отступ сверху (px)',
      'settings.insetBottom': 'Отступ снизу (px)',
      'settings.controls': 'Колонка управления',
      'settings.controlsHint': 'Кнопки правки, настроек и трея справа от сетки. Три зазора: между кнопками, до сетки слева и до стенки сайдбара справа.',
      'settings.ctrlGap': 'Между кнопками (px)',
      'settings.ctrlGapLeft': 'До сетки слева (px)',
      'settings.ctrlGapRight': 'До стенки справа (px)',
      'settings.glowPad': 'Охват свечения (px)',
      'settings.glowStrength': 'Яркость свечения (%)',
      'settings.traySection': 'Трей',
      'settings.trayHint': 'Панели, не поместившиеся в сетку, уезжают в трей. Кнопка трея рядом с сеткой открывает его поверх сайдбара; высота следует за содержимым.',
      'settings.trayCols': 'Колонки трея',
      'settings.trayRows': 'Максимум рядов трея',
      'settings.trayCell': 'Высота ряда трея (px)',
      'settings.trayGap': 'Зазор трея (px)',
      'settings.grid': 'Сетка',
      'settings.glow': 'Свечение',
      'settings.glowHint': 'Охват и яркость свечения при наведении. Пресеты закрывают обычные случаи, числа — точная подстройка.',
      'settings.glowOff': 'Выкл',
      'settings.glowSoft': 'Мягко',
      'settings.glowStandard': 'Обычно',
      'settings.glowStrong': 'Ярко',
      'settings.slotsShort': 'слотов',
      'settings.trayShort': 'в трее',
      'settings.equalize': 'Как сверху',
      'settings.equalizeHint': 'Поставить нижний отступ равным верхнему.',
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
      'grid.tray': '面板收纳栏',
      'grid.trayClose': '关闭收纳栏',
      'settings.title': '面板网格',
      'settings.subtitle': '将侧边栏面板按钮排列成网格。',
      'settings.cols': '列数',
      'settings.rows': '行数',
      'settings.cell': '行高 (px)',
      'settings.gap': '间距 (px)',
      'settings.alignX': '水平',
      'settings.alignY': '垂直',
      'settings.alignLeft': '左',
      'settings.alignCenter': '居中',
      'settings.alignRight': '右',
      'settings.alignTop': '上',
      'settings.alignMiddle': '居中',
      'settings.alignBottom': '下',
      'settings.labels': '显示标签',
      'settings.wrapLabels': '标签换行',
      'settings.wrapLabelsHint': '标签按行高能容纳的行数换行，超出的部分以省略号结尾。',
      'settings.labelFont': '文字大小 (px)',
      'settings.glyphSize': '图标大小 (px)',
      'settings.lockSizes': '联动尺寸',
      'settings.lockSizesHint': '两者一起变化：一个 +1，另一个也 +1，因此设定的差值保持不变。',
      'settings.compact': '隐藏空行',
      'settings.hideNewSession': '隐藏“新建会话”',
      'settings.hideNewSessionHint': '在展开的侧边栏中腾出一行。收起为窄栏时图标保留；快捷键仍可新建会话。',
      'settings.pinGrid': '固定网格',
      'settings.pinGridHint': '核心会滚动掉面板列表，让工作区列表保持可见。开启后网格固定不动，工作区区域占用剩余高度并自行滚动。网格高于侧边栏时不启用。',
      'settings.placement': '放置',
      'settings.placementHint': '在侧边栏拖动磁贴，或在此选择槽位。',
      'settings.unplaced': '未放置',
      'settings.slot': '槽位',
      'settings.reset': '重置布局',
      'settings.close': '完成',
      'settings.closeLabel': '关闭设置',
      'settings.used': '已用槽位',
      'settings.spacing': '间距',
      'settings.spacingHint': '网格块上方与下方的留白（px）。数值相同则块在标题和列表之间居中。',
      'settings.insetTop': '上方间距 (px)',
      'settings.insetBottom': '下方间距 (px)',
      'settings.controls': '控制列',
      'settings.controlsHint': '网格右侧的编辑、设置与收纳栏按钮。三个间距：按钮之间、左侧到网格、右侧到侧边栏边缘。',
      'settings.ctrlGap': '按钮之间 (px)',
      'settings.ctrlGapLeft': '左侧到网格 (px)',
      'settings.ctrlGapRight': '右侧到边缘 (px)',
      'settings.glowPad': '悬停光晕范围 (px)',
      'settings.glowStrength': '悬停光晕亮度 (%)',
      'settings.traySection': '收纳栏',
      'settings.trayHint': '放不进网格的面板会进入收纳栏。网格旁的按钮会在侧边栏之上打开它，高度随内容变化。',
      'settings.trayCols': '收纳栏列数',
      'settings.trayRows': '收纳栏最大行数',
      'settings.trayCell': '收纳栏行高 (px)',
      'settings.trayGap': '收纳栏间距 (px)',
      'settings.grid': '网格',
      'settings.glow': '辉光',
      'settings.glowHint': '悬停辉光的范围与亮度。预设覆盖常见情况，数值用于精细调整。',
      'settings.glowOff': '关闭',
      'settings.glowSoft': '柔和',
      'settings.glowStandard': '标准',
      'settings.glowStrong': '明亮',
      'settings.slotsShort': '槽位',
      'settings.trayShort': '在收纳栏',
      'settings.equalize': '同上',
      'settings.equalizeHint': '将下方间距设为与上方相同。',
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
     * Значение из закрытого списка: неизвестное (старая раскладка, опечатка)
     * заменяется фолбэком, поэтому CSS никогда не получает мусор.
     * @param value - сырое значение.
     * @param allowed - допустимые значения.
     * @param fallback - значение при промахе.
     * @returns одно из `allowed`.
     */
    function pickChoice(value, allowed, fallback) {
      return allowed.indexOf(value) === -1 ? fallback : value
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
        ctrlGap: clampInt(raw && raw.ctrlGap, LIMITS.ctrlGap, src.ctrlGap),
        ctrlGapLeft: clampInt(raw && raw.ctrlGapLeft, LIMITS.ctrlGapLeft, src.ctrlGapLeft),
        ctrlGapRight: clampInt(raw && raw.ctrlGapRight, LIMITS.ctrlGapRight, src.ctrlGapRight),
        insetTop: clampInt(raw && raw.insetTop, LIMITS.insetTop, src.insetTop),
        insetBottom: clampInt(raw && raw.insetBottom, LIMITS.insetBottom, src.insetBottom),
        glowPad: clampInt(raw && raw.glowPad, LIMITS.glowPad, src.glowPad),
        glowStrength: clampInt(raw && raw.glowStrength, LIMITS.glowStrength, src.glowStrength),
        showLabels: raw && typeof raw.showLabels === 'boolean' ? raw.showLabels : src.showLabels === true,
        wrapLabels: raw && typeof raw.wrapLabels === 'boolean' ? raw.wrapLabels : src.wrapLabels === true,
        compact: raw && typeof raw.compact === 'boolean' ? raw.compact : src.compact !== false,
        hideNewSession: raw && typeof raw.hideNewSession === 'boolean' ? raw.hideNewSession : src.hideNewSession === true,
        pinGrid: raw && typeof raw.pinGrid === 'boolean' ? raw.pinGrid : src.pinGrid !== false,
        trayCols: clampInt(raw && raw.trayCols, LIMITS.trayCols, src.trayCols),
        trayRows: clampInt(raw && raw.trayRows, LIMITS.trayRows, src.trayRows),
        trayCell: clampInt(raw && raw.trayCell, LIMITS.trayCell, src.trayCell),
        trayGap: clampInt(raw && raw.trayGap, LIMITS.trayGap, src.trayGap),
        alignX: pickChoice(raw && raw.alignX, ALIGN_X, pickChoice(src.alignX, ALIGN_X, DEFAULTS.alignX)),
        alignY: pickChoice(raw && raw.alignY, ALIGN_Y, pickChoice(src.alignY, ALIGN_Y, DEFAULTS.alignY)),
        labelFont: clampInt(raw && raw.labelFont, LIMITS.labelFont, src.labelFont),
        glyphSize: clampInt(raw && raw.glyphSize, LIMITS.glyphSize, src.glyphSize),
        lockSizes: raw && typeof raw.lockSizes === 'boolean' ? raw.lockSizes : src.lockSizes === true,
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
          ctrlGap: layout.ctrlGap,
          ctrlGapLeft: layout.ctrlGapLeft,
          ctrlGapRight: layout.ctrlGapRight,
          insetTop: layout.insetTop,
          insetBottom: layout.insetBottom,
          glowPad: layout.glowPad,
          glowStrength: layout.glowStrength,
          showLabels: layout.showLabels,
          wrapLabels: layout.wrapLabels === true,
          compact: layout.compact,
          hideNewSession: layout.hideNewSession === true,
          pinGrid: layout.pinGrid !== false,
          trayCols: layout.trayCols,
          trayRows: layout.trayRows,
          trayCell: layout.trayCell,
          trayGap: layout.trayGap,
          alignX: layout.alignX,
          alignY: layout.alignY,
          labelFont: layout.labelFont,
          glyphSize: layout.glyphSize,
          lockSizes: layout.lockSizes === true,
          slots: layout.slots,
          pool: layout.pool,
        }))
      } catch (error) {
        /* приватный режим / квота: раскладка живёт до перезагрузки */
      }
    }

    // ── Секции панели настроек ────────────────────────────────────────────

    /** Порядок секций в панели настроек. */
    var SECTIONS = ['grid', 'spacing', 'controls', 'glow', 'tray', 'placement']
    /** Какие секции раскрыты при первом запуске. */
    var SECTIONS_OPEN = { grid: true, spacing: false, controls: false, glow: false, tray: false, placement: true }

    /**
     * Привести состояние секций к полной и валидной карте.
     * Терпит что угодно (в том числе `true` вместо объекта): чужая форма входа
     * не должна ронять панель.
     * @param raw - сохранённая или живая карта состояний.
     * @returns карта `{секция: boolean}` по всем секциям.
     */
    function normalizeSections(raw) {
      var out = {}
      for (var i = 0; i < SECTIONS.length; i++) {
        var key = SECTIONS[i]
        out[key] = raw !== null && typeof raw === 'object' && typeof raw[key] === 'boolean'
          ? raw[key]
          : SECTIONS_OPEN[key]
      }
      return out
    }

    /**
     * Прочитать состояние секций из localStorage.
     * @returns сырая карта или null.
     */
    function readSections() {
      try {
        var text = window.localStorage.getItem(UI_KEY)
        if (text === null || text.length === 0) return null
        var parsed = JSON.parse(text)
        if (parsed === null || typeof parsed !== 'object') return null
        return parsed.open !== null && typeof parsed.open === 'object' ? parsed.open : null
      } catch (error) {
        return null
      }
    }

    /**
     * Записать состояние секций (тихо игнорируем запрет хранилища).
     * @param open - карта состояний.
     */
    function writeSections(open) {
      try {
        window.localStorage.setItem(UI_KEY, JSON.stringify({ v: 1, open: open }))
      } catch (error) {
        /* приватный режим / квота: секции живут до перезагрузки */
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
        tray: 'M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 12h-4a3 3 0 0 1-6 0H5V5h14v10z',
        chevron: 'M9.29 6.71 8 8l4 4-4 4 1.29 1.29L14.59 12z',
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
     * Кадр глифа: коробка строго размера `size`, в которую кладётся чужая панель.
     *
     * Без коробки глиф, который заполняет родителя (`width:100%;height:100%`),
     * обязан считаться от плитки: она флекс-строка с ЯВНОЙ шириной, и процент
     * разрешается в её внутреннюю ширину. В ядре такой же глиф лежит в
     * `span` шириной по содержимому — там `100%` равно `auto`, поэтому панели
     * и пишут `width:100%` не задумываясь. Результат в плитке: глиф занимал
     * 55–77px из 111 (иконка по центру пустой коробки), подпись как единственный
     * сжимаемый сосед получала остаток в 19–41px — «T…», «Syste…», «Open…»,
     * а между иконкой и текстом оставался пустой воздух. Кадр возвращает
     * `100%` исходный смысл — «столько же, сколько иконка».
     *
     * `flex:none` здесь не украшение: кадр не должен участвовать в сжатии
     * строки, сжимается только подпись.
     * @param props - `size`, `children`.
     * @returns span-кадр.
     */
    function GlyphFrame(props) {
      var size = typeof props.size === 'number' && props.size > 0 ? props.size : 16
      return h('span', {
        className: 'pg-glyph',
        style: { width: size + 'px', height: size + 'px' },
      }, props.children)
    }

    /**
     * Глиф панели: компонент-победитель ячейки слота, отрендеренный с теми же
     * стандартными пропсами, что renderer дал нам, плюс owner-пропсы плитки.
     * Записи со своим `inject` не relay-ятся (их бизнес-фейс не восстановить) —
     * для них монограмма. Всё, что отрендерилось, встаёт в кадр `GlyphFrame`.
     * @param props - `panel`, `size`, `active`, `forward`, `translate`.
     * @returns узел глифа.
     */
    function Glyph(props) {
      var panel = props.panel
      var entry = panel ? panel.entry : undefined
      var fallback = h(Monogram, { label: panel ? panel.label : '' })
      if (entry === undefined || typeof entry.component !== 'function' || entry.inject !== undefined) {
        return h(GlyphFrame, { size: props.size }, fallback)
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
      return h(GlyphFrame, { size: props.size },
        h(GlyphBoundary, { panelId: panel.id, fallback: fallback },
          h(entry.component, childProps)))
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
     * Живой id панели основной колонки: `null` — беседа, `undefined` — источник
     * недоступен. Тот же селектор-хук слота, на котором держится подсветка
     * плитки, поэтому трей видит ровно то же состояние, что и сетка.
     * @param usePanelInfo - селектор-хук слота.
     * @returns id панели, `null` или `undefined`.
     */
    function useActivePanelId(usePanelInfo) {
      if (typeof usePanelInfo !== 'function') return undefined
      return usePanelInfo(function (info) {
        if (info === undefined || info === null) return undefined
        var id = info.activePanelId
        return typeof id === 'string' && id.length > 0 ? id : null
      })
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

    // ── Трей: панель поверх сайдбара ─────────────────────────────────────

    /**
     * Геометрия панели трея по строке списка панелей. Панель встаёт поверх
     * сайдбара: по его ширине (ширина списка панелей), сразу под своей строкой.
     * Высота не вычисляется — она складывается из содержимого, а `maxHeight`
     * держит только край окна, чтобы панель никогда не уезжала за него.
     * @param anchor - корень нашей записи (узел внутри строки-кнопки списка).
     * @returns `{ left, top, width, maxHeight }` в пикселях вьюпорта.
     */
    function measureTray(anchor) {
      var viewWidth = typeof window.innerWidth === 'number' && window.innerWidth > 0 ? window.innerWidth : 0
      var viewHeight = typeof window.innerHeight === 'number' && window.innerHeight > 0 ? window.innerHeight : 0
      var width = 260
      var left = 8
      var top = 8
      if (viewHeight === 0) return { left: left, top: top, width: width, maxHeight: 480 }
      var row = null
      var list = null
      if (anchor !== null && anchor !== undefined && typeof anchor.closest === 'function') {
        row = anchor.closest('button')
        // Список панелей — это `nav`, а не родитель строки: с 0.2.2 у строки
        // появилась обёртка `div`, и «родитель кнопки» ею бы и оказался.
        list = typeof anchor.closest === 'function' ? anchor.closest('nav') : null
        if (list === null) list = row !== null && row.parentElement !== null ? row.parentElement : row
      }
      if (list === null || typeof list.getBoundingClientRect !== 'function') {
        return { left: left, top: top, width: width, maxHeight: viewHeight - 16 }
      }
      /**
       * Ширина и левый край берутся у нашей собственной строки-сетки, а не у
       * списка: сетка выходит в поля навигации (по 10px от краёв сайдбара), и
       * панель трея должна встать с ней ровно в одну вертикаль.
       */
      var selfRect = typeof anchor.getBoundingClientRect === 'function'
        ? anchor.getBoundingClientRect()
        : null
      var listRect = selfRect !== null && isFinite(selfRect.width) && selfRect.width >= 120
        ? selfRect
        : list.getBoundingClientRect()
      var rowRect = row !== null && typeof row.getBoundingClientRect === 'function'
        ? row.getBoundingClientRect()
        : listRect
      var measured = Math.round(listRect.width)
      if (isFinite(measured) && measured >= 120) width = measured
      if (viewWidth > 0 && width > viewWidth - 16) width = viewWidth - 16
      left = Math.round(listRect.left)
      if (!isFinite(left) || left < 4) left = 4
      if (viewWidth > 0 && left + width > viewWidth - 8) left = Math.max(4, viewWidth - width - 8)
      top = Math.round(rowRect.bottom + 6)
      if (!isFinite(top) || top < 4) top = 4
      var maxHeight = viewHeight - top - 10
      /**
       * Высокая сетка может увести низ своей строки за край окна: тогда панель
       * поднимается выше, чтобы у неё осталось место, вместо того чтобы уехать
       * за экран.
       */
      if (maxHeight < 120) {
        top = Math.max(4, viewHeight - 130)
        maxHeight = Math.max(96, viewHeight - top - 10)
      }
      return { left: left, top: top, width: width, maxHeight: maxHeight }
    }

    /**
     * Верхний видимый сосед списка панелей — то, от чего мерится воздух над
     * сеткой. До 0.2.2 список был прямым ребёнком сайдбара, и соседом была
     * кнопка New Session (`nav.previousElementSibling`). С 0.2.2 список живёт
     * внутри секции прокрутки, поэтому сосед ищется по цепочке предков вверх:
     * первый непустой предыдущий элемент. Выше слота сайдбара цепочка
     * обрывается — иначе можно поймать соседнюю колонку приложения.
     * @param nav - список панелей (тег nav).
     * @returns элемент-сосед либо null, если выше ничего нет.
     */
    function neighbourAbove(nav) {
      if (nav === null || nav === undefined) return null
      var scope = typeof nav.closest === 'function' ? nav.closest('[data-slot="sidebar"]') : null
      var level = nav
      while (level !== null) {
        var prev = level.previousElementSibling
        while (prev !== null) {
          var rect = typeof prev.getBoundingClientRect === 'function'
            ? prev.getBoundingClientRect()
            : { width: 0, height: 0 }
          if (rect.height > 0 || rect.width > 0) return prev
          prev = prev.previousElementSibling
        }
        if (level === scope || level.parentElement === null) return null
        level = level.parentElement
      }
      return null
    }

    /**
     * Ближайший прокручиваемый предок и его верхний край. Выше него блок
     * поднимать нельзя: с 0.2.2 список панелей лежит в секции с
     * `overflow-y:auto`, а ребёнок, поднятый над её верхом, обрезается —
     * прокрутка не идёт в минус.
     *
     * Элемент возвращается вместе с координатой: подъём сравнивает его и со
     * `scrollTop` своей секции, а делать это можно только зная, тот ли это
     * элемент, что прокручивается.
     * @param node - узел внутри списка.
     * @returns `{ element, top }` либо null, если прокрутки нет.
     */
    function clipBoxOf(node) {
      if (node === null || node === undefined) return null
      var level = node.parentElement
      while (level !== null && level !== document.body) {
        var style = null
        if (typeof window.getComputedStyle === 'function') {
          try {
            style = window.getComputedStyle(level)
          } catch (error) {
            style = null
          }
        }
        if (style !== null && style.overflowY !== '' && style.overflowY !== 'visible') {
          var rect = level.getBoundingClientRect()
          return { element: level, top: rect.top + (parseFloat(style.borderTopWidth) || 0) }
        }
        level = level.parentElement
      }
      return null
    }

    /**
     * Секция прокрутки сайдбара и список панелей внутри неё.
     *
     * С 0.2.2 навигация и регион workspace'ов лежат в одной секции с
     * `overflow-y:auto`; ядро помечает её публичным атрибутом
     * `data-sidebar-scrollport` (в свёрнутом сайдбаре атрибута нет). Опора только
     * на этот крючок и на тег `nav`: hashed-классов и имён чужих плагинов здесь
     * нет, а если ядро сменит разметку — режим просто не включится.
     * @param node - корень нашей записи.
     * @returns `{ nav, scroller }` либо null, если секции нет.
     */
    function scrollportOf(node) {
      if (node === null || node === undefined || typeof node.closest !== 'function') return null
      var nav = node.closest('nav')
      if (nav === null || nav.parentElement === null) return null
      var scroller = nav.parentElement
      if (typeof scroller.hasAttribute !== 'function') return null
      if (scroller.hasAttribute('data-sidebar-scrollport') !== true) return null
      return { nav: nav, scroller: scroller }
    }

    /**
     * Полоса, которую сетка занимает в секции прокрутки: от её верхнего края до
     * низа сетки плюс воздух под ней. Ровно на эту высоту растягивается список
     * панелей в режиме прижатия, а остаток секции достаётся региону
     * workspace'ов — поэтому мерить надо коробку сетки, а не списка: у строки
     * свой `padding`, и её коробка НЕ совпадает с блоком (блок поднят на
     * `--pg-lift`, а по низу висит отрицательное поле строки).
     *
     * Воздух считается как `insetBottom - нижний padding строки`: штатная
     * разметка уже оставляет этот padding под блоком, а поле строки
     * (`insetBottom - 12px`) съедает его. Поэтому при дефолтных 5/5 воздух под
     * блоком равен нулю, и включение прижатия не сдвигает секцию workspace'ов
     * вниз — числа настройки продолжают работать так же, как без него.
     * @param node - корень нашей записи.
     * @param scroller - секция прокрутки.
     * @returns целая высота полосы в px либо null, если геометрия ещё не сошлась.
     */
    function gridBand(node, scroller) {
      if (typeof node.getBoundingClientRect !== 'function') return null
      var rootRect = node.getBoundingClientRect()
      var scrollerRect = scroller.getBoundingClientRect()
      var inset = parseFloat(node.style.getPropertyValue('--pg-inset-bottom'))
      if (!isFinite(inset)) inset = 5
      var row = typeof node.closest === 'function' ? node.closest('button') : null
      var padding = 5
      if (row !== null && typeof window.getComputedStyle === 'function') {
        var style = null
        try {
          style = window.getComputedStyle(row)
        } catch (error) {
          style = null
        }
        var measured = style === null ? NaN : parseFloat(style.paddingBottom)
        if (isFinite(measured)) padding = measured
      }
      var air = inset - padding
      if (!isFinite(air) || air < 0) air = 0
      var scrolled = typeof scroller.scrollTop === 'number' ? scroller.scrollTop : 0
      var band = Math.round(rootRect.bottom + air - scrollerRect.top + scrolled)
      if (!isFinite(band) || band <= 0) return null
      return band
    }

    /**
     * Ширина колонки сетки ЦЕЛЫМИ пикселями.
     *
     * Зачем: `repeat(N, minmax(0,1fr))` на дробной ширине даёт дробные траки
     * (например 54.25px). Chromium щёлкает каждую границу плитки к пикселю
     * сетки отдельно, поэтому зазоры начинают чередоваться 4px / 5px — на
     * экране с dpr 1 это видно как «между средними колонками отступ больше».
     * Целые траки снимают проблему при любом dpr: все плитки стоят на одной
     * дробной базе и округляются одинаково.
     *
     * Остаток (0..N-1 px) остаётся справа внутри элемента сетки: кнопки
     * управления держатся за правый край строки (сетка растянута, а траки
     * фиксированы), поэтому внешние поля сайдбара не меняются.
     *
     * @param ref - ref элемента сетки.
     * @param cols - число колонок.
     * @param gap - зазор между колонками в px.
     * @returns целая ширина трака либо null, пока ширину не измерили (SSR).
     */
    function useTrackWidth(ref, cols, gap) {
      var [track, setTrack] = useState(null)
      useEffect(function () {
        var node = ref.current
        if (node === null || node === undefined) return undefined
        function measure() {
          var total = typeof node.clientWidth === 'number' ? node.clientWidth : 0
          if (!isFinite(total) || total <= 0) return
          var usable = total - gap * (cols - 1)
          var next = Math.floor(usable / cols)
          if (!isFinite(next)) return
          if (next < 8) next = 8
          setTrack(function (prev) { return prev === next ? prev : next })
        }
        measure()
        if (typeof ResizeObserver !== 'function') return undefined
        var observer = new ResizeObserver(measure)
        observer.observe(node)
        return function () {
          observer.disconnect()
        }
      }, [cols, gap])
      return track
    }

    /**
     * Кнопка панели в трее: глиф плюс (опционально) подпись. Клик открывает
     * панель и закрывает трей; в edit-режиме кнопка перетаскивается в слот
     * сетки — тем же каналом `pool`, которым раньше ходили чипы.
     * @param props - пропсы элемента и общие пропсы трея.
     * @returns узел кнопки трея.
     */
    function TrayItem(props) {
      var panel = props.panel
      var active = useActive(props.usePanelInfo, panel.id)
      var editing = props.editing === true
      var children = [h(Glyph, {
        key: 'glyph',
        panel: panel,
        size: 16,
        active: active,
        forward: props.forward,
        translate: props.translate,
      })]
      if (props.showLabels === true) {
        children.push(h('span', { key: 'label', className: 'pg-tile-text' }, panel.label))
      }
      var nodeProps = {
        className: 'pg-tray-item',
        role: 'button',
        tabIndex: 0,
        title: panel.label,
        'data-pg-tray-item': panel.id,
        'data-pg-active': active ? 'true' : undefined,
        draggable: editing,
        onClick: function (event) {
          event.stopPropagation()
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
            event.dataTransfer.setData('text/plain', panel.id)
            event.dataTransfer.effectAllowed = 'move'
          } catch (error) { /* см. Tile */ }
          props.onDragStart(panel.id)
        }
        nodeProps.onDragEnd = function (event) {
          event.stopPropagation()
          props.onDragEnd()
        }
      }
      return h('div', nodeProps, children)
    }

    /**
     * Панель трея: портал в `document.body` с `position:fixed`. Портал нужен
     * потому, что сайдбар режет `overflow:hidden` (и `pI_x6G_sidebarCol`, и
     * `pI_x6G_frame`), а панель обязана выезжать за его нижнюю границу; и
     * потому, что панель не должна наследовать клики строки-кнопки списка.
     * Координаты берутся у настоящей строки списка, поэтому панель стоит ровно
     * поверх сайдбара, а не поверх беседы.
     * @param props - `layout`, `items`, `t`, `getAnchor`, `editing`, `forward`,
     *   `translate`, `usePanelInfo`, `showLabels`, `panelActive`, `onSelect`,
     *   `onClose`, `onDragStart`, `onDragEnd`.
     * @returns портал панели (первый кадр — с `visibility:hidden`, пока не пришла
     *   геометрия).
     */
    function TrayPanel(props) {
      var t = props.t
      var layout = props.layout
      var panelRef = useRef(null)
      var gridRef = useRef(null)
      var trayTrack = useTrackWidth(gridRef, layout.trayCols, layout.trayGap)
      /**
       * `ready: false` — первый кадр: координаты ещё запасные, панель скрыта.
       * Так она не мигает в углу экрана, пока эффект не измерит строку списка,
       * и при этом её разметка существует с первого рендера (её видит SSR-тест).
       */
      var [geometry, setGeometry] = useState(function () {
        return { box: measureTray(props.getAnchor()), ready: false }
      })

      useEffect(function () {
        function measure() {
          setGeometry({ box: measureTray(props.getAnchor()), ready: true })
        }
        measure()
        window.addEventListener('resize', measure)
        window.addEventListener('scroll', measure, true)
        return function () {
          window.removeEventListener('resize', measure)
          window.removeEventListener('scroll', measure, true)
        }
      }, [])

      // Escape и клик мимо панели. Клик по нашей строке не считается «мимо»:
      // кнопка трея сама переключает состояние, а не закрывает и открывает его
      // подряд.
      useEffect(function () {
        function onKey(event) {
          if (event.key !== 'Escape') return
          // Панель настроек перекрывает трей: пока она открыта, Escape её и
          // закрывает, а не трей за ней.
          if (typeof document.querySelector === 'function' && document.querySelector('.pg-modal') !== null) return
          event.stopPropagation()
          props.onClose()
        }
        function onPointerDown(event) {
          /**
           * Пока открыта панель плагина, клик мимо трея трей не закрывает: он
           * закрывается выходом из панели (или своей кнопкой/крестиком/Escape),
           * иначе переключение панелей и работа внутри панели гасили бы его.
           */
          if (props.panelActive === true) return
          var panel = panelRef.current
          if (panel !== null && typeof panel.contains === 'function' && panel.contains(event.target)) return
          var anchor = props.getAnchor()
          if (anchor !== null && anchor !== undefined
            && typeof anchor.contains === 'function' && anchor.contains(event.target)) return
          props.onClose()
        }
        document.addEventListener('keydown', onKey, true)
        document.addEventListener('pointerdown', onPointerDown, true)
        return function () {
          document.removeEventListener('keydown', onKey, true)
          document.removeEventListener('pointerdown', onPointerDown, true)
        }
      }, [props.panelActive])

      var box = geometry.box
      var gridStyle = {
        '--pg-tray-cols': String(layout.trayCols),
        '--pg-tray-cell': layout.trayCell + 'px',
        '--pg-tray-label-lines': String(labelLines(layout.trayCell, 11)),
        '--pg-tray-gap': layout.trayGap + 'px',
        // Трей живёт в портале на `document.body`, поэтому наследовать
        // переменные корня он не может — свои имена, те же значения.
        '--pg-tray-justify': JUSTIFY[layout.alignX],
        '--pg-tray-align': ALIGN_ITEMS[layout.alignY],
        /** Предел видимых рядов: дальше сетка прокручивается внутри панели. */
        maxHeight: (layout.trayRows * layout.trayCell
          + Math.max(0, layout.trayRows - 1) * layout.trayGap) + 'px',
      }
      if (trayTrack !== null) {
        gridStyle.gridTemplateColumns = 'repeat(' + layout.trayCols + ',' + trayTrack + 'px)'
      }

      return reactDom.createPortal(h('div', {
        className: 'pg-tray',
        role: 'dialog',
        'aria-label': t('grid.tray'),
        'data-pg-tray': 'open',
        // Гейт переноса тот же, что у сетки: панель трея живёт в портале и
        // наследует только свои переменные, атрибут нужен ей собственный.
        'data-pg-wrap': layout.wrapLabels === true ? 'true' : undefined,
        ref: panelRef,
        style: {
          left: box.left + 'px',
          top: box.top + 'px',
          width: box.width + 'px',
          maxHeight: box.maxHeight + 'px',
          visibility: geometry.ready === true ? undefined : 'hidden',
        },
      }, [
        h('div', { className: 'pg-tray-head', key: 'head' },
          h('span', { className: 'pg-tray-title' }, t('grid.tray')),
          h('span', { className: 'pg-tray-num', key: 'num' }, String(props.items.length)),
          h('div', {
            className: 'pg-btn',
            role: 'button',
            tabIndex: 0,
            title: t('grid.trayClose'),
            'aria-label': t('grid.trayClose'),
            onClick: function (event) {
              event.stopPropagation()
              props.onClose()
            },
            onKeyDown: function (event) {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              event.stopPropagation()
              props.onClose()
            },
          }, h(PgIcon, { name: 'close', size: 11 }))),
        h('div', { className: 'pg-tray-grid', key: 'grid', ref: gridRef, style: gridStyle },
          props.items.map(function (item) {
            return h(TrayItem, {
              key: item.id,
              panel: item,
              editing: props.editing,
              showLabels: props.showLabels,
              usePanelInfo: props.usePanelInfo,
              forward: props.forward,
              translate: props.translate,
              onSelect: props.onSelect,
              onDragStart: props.onDragStart,
              onDragEnd: props.onDragEnd,
            })
          })),
      ]), document.body)
    }

    // ── Панель настроек ──────────────────────────────────────────────────

    /**
     * Одна числовая настройка.
     * @param props - `label`, `value`, `min`, `max`, `onChange`.
     * @returns строка настройки.
     */
    function NumberRow(props) {
      return h('label', {
        className: 'pg-row',
        // Имя настройки в `data-`: автопроверки ищут поле по нему, а не по
        // подписи, которая зависит от языка интерфейса.
        'data-pg-number': props.name,
      },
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
     * Строка-переключатель панели настроек.
     * @param props - `label`, `value`, `onChange(next)`.
     * @returns строка со свитчем.
     */
    function SwitchRow(props) {
      var on = props.value === true
      function toggle() { props.onChange(on !== true) }
      return h('label', {
        className: 'pg-row pg-row-switch',
        // Имя тумблера в `data-`: автопроверки цепляются за него, а не за
        // подпись, которая зависит от языка интерфейса.
        'data-pg-switch': props.name,
      },
        h('span', { className: 'pg-row-label' }, props.label),
        h('span', {
          className: 'pg-switch',
          role: 'switch',
          tabIndex: 0,
          'aria-checked': on ? 'true' : 'false',
          'data-pg-on': on ? 'true' : undefined,
          onClick: toggle,
          onKeyDown: function (event) {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              toggle()
            }
          },
        }, h('span', { className: 'pg-switch-knob' })))
    }

    /**
     * Строка-сегменты: взаимоисключающий выбор из закрытого списка. Сейчас это
     * выравнивание содержимого плитки по двум осям.
     *
     * Отдельный компонент, а не `PresetChip`: у пресетов свечения своя семантика
     * и свои селекторы в проверках (`[data-pg-preset]`), а здесь значение — часть
     * раскладки, поэтому ось и значение стоят в `data-`атрибутах, стабильных для
     * тестов и не зависящих от языка интерфейса.
     * @param props - `name`, `label`, `value`, `options`, `onChange`.
     * @returns строка с сегментами.
     */
    function SegmentedRow(props) {
      return h('div', { className: 'pg-row pg-row-seg' },
        h('span', { className: 'pg-row-label' }, props.label),
        h('div', { className: 'pg-seg', role: 'group', 'aria-label': props.label },
          props.options.map(function (option) {
            var on = props.value === option.value
            return h('div', {
              key: option.value,
              className: 'pg-seg-item',
              role: 'button',
              tabIndex: 0,
              title: option.title,
              'data-pg-seg': props.name,
              'data-pg-value': option.value,
              'data-pg-on': on ? 'true' : undefined,
              'aria-pressed': on ? 'true' : 'false',
              onClick: function () { props.onChange(option.value) },
              onKeyDown: function (event) {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                props.onChange(option.value)
              },
            }, option.label)
          })))
    }

    /**
     * Сворачиваемая группа настроек. Тело живёт в DOM всегда (значения не
     * теряются и остаются доступны поиску/скринридеру при раскрытии),
     * закрытое состояние — атрибут `hidden` плюс `data-pg-open` для стилей.
     * @param props - `id`, `title`, `summary`, `hint`, `open`, `onToggle`, `children`.
     * @returns секция.
     */
    function SettingsSection(props) {
      var open = props.open !== false
      var bodyId = 'pg-sec-' + props.id
      return h('section', {
        className: 'pg-section',
        'data-pg-section': props.id,
        'data-pg-open': open ? 'true' : 'false',
        'aria-labelledby': bodyId + '-title',
      },
        h('div', {
          className: 'pg-section-head',
          role: 'button',
          tabIndex: 0,
          'aria-expanded': open ? 'true' : 'false',
          'aria-controls': bodyId,
          onClick: props.onToggle,
          onKeyDown: function (event) {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              props.onToggle()
            }
          },
        },
          h('span', { className: 'pg-section-chevron' }, h(PgIcon, { name: 'chevron', size: 11 })),
          h('span', { className: 'pg-section-title', id: bodyId + '-title' }, props.title),
          props.summary === undefined || props.summary === null
            ? null
            : h('span', { className: 'pg-section-sum' }, String(props.summary))),
        h('div', { className: 'pg-section-body', id: bodyId, hidden: open ? undefined : true },
          props.hint ? h('div', { className: 'pg-muted pg-hint' }, props.hint) : null,
          props.children))
    }

    /** Готовые сочетания «охват / яркость» свечения: числа остаются для точной подстройки. */
    var GLOW_PRESETS = [
      { id: 'off', label: 'settings.glowOff', pad: 0, strength: 0 },
      { id: 'soft', label: 'settings.glowSoft', pad: 4, strength: 60 },
      { id: 'standard', label: 'settings.glowStandard', pad: DEFAULTS.glowPad, strength: DEFAULTS.glowStrength },
      { id: 'strong', label: 'settings.glowStrong', pad: 10, strength: 250 },
    ]

    /**
     * Чип-пресет: взаимоисключающая кнопка в ряду.
     * @param props - `id`, `active`, `onSelect`, `children`.
     * @returns чип.
     */
    function PresetChip(props) {
      return h('div', {
        className: 'pg-chip',
        role: 'button',
        tabIndex: 0,
        'data-pg-preset': props.id,
        'data-pg-on': props.active === true ? 'true' : undefined,
        'aria-pressed': props.active === true ? 'true' : 'false',
        onClick: props.onSelect,
        onKeyDown: function (event) {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            props.onSelect()
          }
        },
      }, props.children)
    }

    /**
     * Чип-действие: разовая команда (не переключатель).
     * @param props - `label`, `title`, `onClick`.
     * @returns чип.
     */
    function TextAction(props) {
      return h('div', {
        className: 'pg-chip pg-chip-action',
        role: 'button',
        tabIndex: 0,
        title: props.title,
        onClick: props.onClick,
        onKeyDown: function (event) {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            props.onClick()
          }
        },
      }, props.label)
    }

    /**
     * Модальная панель настроек сетки (портал в document.body).
     * Пять сворачиваемых групп: сетка, отступы, свечение, трей, размещение.
     * Каждая голова показывает сводку текущих значений, поэтому закрытая
     * группа не прячет состояние — только ручки.
     * @param props - `layout`, `panels`, `cells`, `trayCount`, `onChange`, `onPlace`,
     *   `onReset`, `onClose`, `t`.
     * @returns узел модалки.
     */
    function SettingsDialog(props) {
      var dialogRef = useRef(null)
      var layout = props.layout
      var t = props.t
      var [sections, setSections] = useState(function () { return normalizeSections(readSections()) })
      var open = normalizeSections(sections)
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

      /**
       * Переключить секцию и запомнить выбор между открытиями панели.
       * @param id - идентификатор секции.
       */
      function toggleSection(id) {
        setSections(function (prev) {
          var next = normalizeSections(prev)
          next[id] = next[id] !== true
          writeSections(next)
          return next
        })
      }

      /**
       * Собрать одну секцию.
       * @param id - идентификатор секции.
       * @param title - заголовок.
       * @param summary - сводка значений справа от заголовка.
       * @param hint - пояснение под заголовком.
       * @param children - содержимое.
       * @returns узел секции.
       */
      function section(id, title, summary, hint, children) {
        return h(SettingsSection, {
          key: id,
          id: id,
          title: title,
          summary: summary,
          hint: hint,
          open: open[id],
          onToggle: function () { toggleSection(id) },
        }, children)
      }

      var slotCount = layout.cols * layout.rows
      var used = 0
      for (var i = 0; i < props.cells.length; i++) if (props.cells[i] !== null) used += 1
      var trayCount = props.trayCount === undefined ? 0 : props.trayCount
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
        section('grid', t('settings.grid'),
          layout.cols + '×' + layout.rows + ' · ' + layout.cell + 'px', null, [
            h('div', { className: 'pg-grid2', key: 'nums' },
              h(NumberRow, {
                key: 'cols', name: 'cols', label: t('settings.cols'), value: layout.cols,
                min: LIMITS.cols[0], max: LIMITS.cols[1],
                onChange: function (value) { props.onChange({ cols: value }) },
              }),
              h(NumberRow, {
                key: 'rows', name: 'rows', label: t('settings.rows'), value: layout.rows,
                min: LIMITS.rows[0], max: LIMITS.rows[1],
                onChange: function (value) { props.onChange({ rows: value }) },
              }),
              h(NumberRow, {
                key: 'cell', name: 'cell', label: t('settings.cell'), value: layout.cell,
                min: LIMITS.cell[0], max: LIMITS.cell[1],
                onChange: function (value) { props.onChange({ cell: value }) },
              }),
              h(NumberRow, {
                key: 'gap', name: 'gap', label: t('settings.gap'), value: layout.gap,
                min: LIMITS.gap[0], max: LIMITS.gap[1],
                onChange: function (value) { props.onChange({ gap: value }) },
              }),
              h(NumberRow, {
                key: 'labelFont', name: 'labelFont', label: t('settings.labelFont'), value: layout.labelFont,
                min: LIMITS.labelFont[0], max: LIMITS.labelFont[1],
                onChange: function (value) { props.onChange({ labelFont: value }) },
              }),
              h(NumberRow, {
                key: 'glyphSize', name: 'glyphSize', label: t('settings.glyphSize'), value: layout.glyphSize,
                min: LIMITS.glyphSize[0], max: LIMITS.glyphSize[1],
                onChange: function (value) { props.onChange({ glyphSize: value }) },
              })),
            h(SwitchRow, {
              key: 'lockSizes', name: 'lockSizes', label: t('settings.lockSizes'), value: layout.lockSizes,
              onChange: function (value) { props.onChange({ lockSizes: value }) },
            }),
            layout.lockSizes === true
              ? h('div', { className: 'pg-muted pg-hint', key: 'lockHint' }, t('settings.lockSizesHint'))
              : null,
            h(SegmentedRow, {
              key: 'alignX', name: 'align-x', label: t('settings.alignX'), value: layout.alignX,
              options: [
                { value: 'left', label: t('settings.alignLeft') },
                { value: 'center', label: t('settings.alignCenter') },
                { value: 'right', label: t('settings.alignRight') },
              ],
              onChange: function (value) { props.onChange({ alignX: value }) },
            }),
            h(SegmentedRow, {
              key: 'alignY', name: 'align-y', label: t('settings.alignY'), value: layout.alignY,
              options: [
                { value: 'top', label: t('settings.alignTop') },
                { value: 'center', label: t('settings.alignMiddle') },
                { value: 'bottom', label: t('settings.alignBottom') },
              ],
              onChange: function (value) { props.onChange({ alignY: value }) },
            }),
            h(SwitchRow, {
              key: 'labels', name: 'labels', label: t('settings.labels'), value: layout.showLabels,
              onChange: function (value) { props.onChange({ showLabels: value }) },
            }),
            h(SwitchRow, {
              key: 'wrapLabels', name: 'wrapLabels', label: t('settings.wrapLabels'), value: layout.wrapLabels,
              onChange: function (value) { props.onChange({ wrapLabels: value }) },
            }),
            layout.wrapLabels === true
              ? h('div', { className: 'pg-muted pg-hint', key: 'wrapHint' }, t('settings.wrapLabelsHint'))
              : null,
            h(SwitchRow, {
              key: 'compact', name: 'compact', label: t('settings.compact'), value: layout.compact,
              onChange: function (value) { props.onChange({ compact: value }) },
            }),
            h(SwitchRow, {
              key: 'hideNewSession', name: 'hideNewSession', label: t('settings.hideNewSession'), value: layout.hideNewSession,
              onChange: function (value) { props.onChange({ hideNewSession: value }) },
            }),
            layout.hideNewSession === true
              ? h('div', { className: 'pg-muted pg-hint', key: 'hnsHint' }, t('settings.hideNewSessionHint'))
              : null,
            h(SwitchRow, {
              key: 'pinGrid', name: 'pinGrid', label: t('settings.pinGrid'), value: layout.pinGrid,
              onChange: function (value) { props.onChange({ pinGrid: value }) },
            }),
            layout.pinGrid === true
              ? h('div', { className: 'pg-muted pg-hint', key: 'pinHint' }, t('settings.pinGridHint'))
              : null,
          ]),
        section('spacing', t('settings.spacing'),
          layout.insetTop + ' / ' + layout.insetBottom + ' px', t('settings.spacingHint'), [
            h('div', { className: 'pg-grid2', key: 'sizes' },
              h(NumberRow, {
                key: 'it', name: 'insetTop', label: t('settings.insetTop'), value: layout.insetTop,
                min: LIMITS.insetTop[0], max: LIMITS.insetTop[1],
                onChange: function (value) { props.onChange({ insetTop: value }) },
              }),
              h(NumberRow, {
                key: 'ib', name: 'insetBottom', label: t('settings.insetBottom'), value: layout.insetBottom,
                min: LIMITS.insetBottom[0], max: LIMITS.insetBottom[1],
                onChange: function (value) { props.onChange({ insetBottom: value }) },
              })),
            layout.insetTop === layout.insetBottom
              ? null
              : h('div', { className: 'pg-actions', key: 'actions' },
                h(TextAction, {
                  label: t('settings.equalize'),
                  title: t('settings.equalizeHint'),
                  onClick: function () { props.onChange({ insetBottom: layout.insetTop }) },
                })),
          ]),
        section('controls', t('settings.controls'),
          layout.ctrlGap + ' · ' + layout.ctrlGapLeft + ' · ' + layout.ctrlGapRight + ' px',
          t('settings.controlsHint'), [
            h('div', { className: 'pg-grid2', key: 'sizes' },
              h(NumberRow, {
                key: 'cg', name: 'ctrlGap', label: t('settings.ctrlGap'), value: layout.ctrlGap,
                min: LIMITS.ctrlGap[0], max: LIMITS.ctrlGap[1],
                onChange: function (value) { props.onChange({ ctrlGap: value }) },
              }),
              h(NumberRow, {
                key: 'cgl', name: 'ctrlGapLeft', label: t('settings.ctrlGapLeft'), value: layout.ctrlGapLeft,
                min: LIMITS.ctrlGapLeft[0], max: LIMITS.ctrlGapLeft[1],
                onChange: function (value) { props.onChange({ ctrlGapLeft: value }) },
              }),
              h(NumberRow, {
                key: 'cgr', name: 'ctrlGapRight', label: t('settings.ctrlGapRight'), value: layout.ctrlGapRight,
                min: LIMITS.ctrlGapRight[0], max: LIMITS.ctrlGapRight[1],
                onChange: function (value) { props.onChange({ ctrlGapRight: value }) },
              })),
          ]),
        section('glow', t('settings.glow'),
          layout.glowPad + 'px · ' + layout.glowStrength + '%', t('settings.glowHint'), [
            h('div', { className: 'pg-presets', key: 'presets' },
              GLOW_PRESETS.map(function (preset) {
                return h(PresetChip, {
                  key: preset.id,
                  id: preset.id,
                  active: layout.glowPad === preset.pad && layout.glowStrength === preset.strength,
                  onSelect: function () {
                    props.onChange({ glowPad: preset.pad, glowStrength: preset.strength })
                  },
                }, t(preset.label))
              })),
            h('div', { className: 'pg-grid2', key: 'sizes' },
              h(NumberRow, {
                key: 'gp', name: 'glowPad', label: t('settings.glowPad'), value: layout.glowPad,
                min: LIMITS.glowPad[0], max: LIMITS.glowPad[1],
                onChange: function (value) { props.onChange({ glowPad: value }) },
              }),
              h(NumberRow, {
                key: 'gs', name: 'glowStrength', label: t('settings.glowStrength'), value: layout.glowStrength,
                min: LIMITS.glowStrength[0], max: LIMITS.glowStrength[1],
                onChange: function (value) { props.onChange({ glowStrength: value }) },
              })),
          ]),
        section('tray', t('settings.traySection'),
          trayCount + ' ' + t('settings.trayShort') + ' · ' + layout.trayCols + '×' + layout.trayRows,
          t('settings.trayHint'), [
            h('div', { className: 'pg-grid2', key: 'sizes' },
              h(NumberRow, {
                key: 'tc', name: 'trayCols', label: t('settings.trayCols'), value: layout.trayCols,
                min: LIMITS.trayCols[0], max: LIMITS.trayCols[1],
                onChange: function (value) { props.onChange({ trayCols: value }) },
              }),
              h(NumberRow, {
                key: 'tr', name: 'trayRows', label: t('settings.trayRows'), value: layout.trayRows,
                min: LIMITS.trayRows[0], max: LIMITS.trayRows[1],
                onChange: function (value) { props.onChange({ trayRows: value }) },
              }),
              h(NumberRow, {
                key: 'tch', name: 'trayCell', label: t('settings.trayCell'), value: layout.trayCell,
                min: LIMITS.trayCell[0], max: LIMITS.trayCell[1],
                onChange: function (value) { props.onChange({ trayCell: value }) },
              }),
              h(NumberRow, {
                key: 'tg', name: 'trayGap', label: t('settings.trayGap'), value: layout.trayGap,
                min: LIMITS.trayGap[0], max: LIMITS.trayGap[1],
                onChange: function (value) { props.onChange({ trayGap: value }) },
              })),
          ]),
        section('placement', t('settings.placement'),
          used + ' / ' + slotCount + ' ' + t('settings.slotsShort'), t('settings.placementHint'), [
            h('div', { className: 'pg-place-list', key: 'list' },
              props.panels.length === 0
                ? h('div', { className: 'pg-muted', key: 'empty' }, '—')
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
                })),
          ])),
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
      var [trayOpen, setTrayOpen] = useState(false)
      /** Какая панель сейчас в основной колонке (`null` — беседа). */
      var activePanel = useActivePanelId(props.usePanelInfo)
      var [dragFrom, setDragFrom] = useState(null)
      var [dragOver, setDragOver] = useState(null)
      /**
       * Прижатие включено (секция прокрутки не переполняется): из этого
       * состояния рендерится наш атрибут `data-pg-pin`, на который опираются
       * CSS-правила. Само число полосы живёт CSS-переменной на секции.
       */
      var [pinned, setPinned] = useState(false)

      // Свежие значения для обработчиков без пересоздания колбэков.
      var layoutRef = useRef(layout)
      layoutRef.current = layout
      var placementRef = useRef(null)
      /** Корень нашей записи: по нему трей мерит строку списка панелей. */
      var rootRef = useRef(null)
      /** Секция прокрутки, на которую мы записали `--pg-grid-extent` (для снятия). */
      var scrollerRef = useRef(null)
      /** Текущее решение о прижатии: стейт переключается только при смене. */
      var pinnedRef = useRef(false)
      /** Элемент сетки: по нему считается целая ширина трака. */
      var gridRef = useRef(null)
      var gridTrack = useTrackWidth(gridRef, layout.cols, layout.gap)
      /**
       * Подъём (или опускание) блока относительно своего места в потоке
       * считается в ref-колбэке корня и ставится CSS-переменной прямо на узел
       * (`--pg-lift`): так значение попадает в первый же кадр, без скачка после
       * `useEffect`. Опорная точка — нижняя граница коробки соседа сверху
       * (ряд New Session либо ряд шапки сайдбара), а предел подъёма вверх —
       * верх своего прокручиваемого контейнера.
       */

      // Список панелей: подписка на мутации слота.
      useEffect(function () {
        return props.pgSubscribe(function () {
          setPanels(props.pgRead())
        })
      }, [])

      /**
       * Воздух над блоком, чтобы он совпал с воздухом под ним (`insetBottom`).
       * Меряется от НИЖНЕЙ ГРАНИЦЫ КОРОБКИ верхнего соседа — так одинаково
       * работает и «кнопка/ряд прямо перед списком», и «ряд-обёртка шапки»:
       * с 0.2.2 список панелей лежит в прокручиваемой секции, её верх — жёсткая
       * граница, и «съесть» пустой `padding` соседа сверху уже нельзя (подъём
       * за край секции обрезал бы верхний ряд плиток). Подъём бывает и
       * отрицательным: если желаемый отступ больше естественного, блок
       * опускается — тогда список становится выше и уступает ему место снизу.
       * Замер устойчив к прокрутке: секция сверена с её `scrollTop`, иначе
       * прокрученное состояние дало бы подъём на весь `scrollTop` в минус.
       * @param node - корень нашей записи.
       */
      function applyLift(node) {
        if (node === null || node === undefined || typeof node.closest !== 'function') return
        var nav = node.closest('nav')
        if (nav === null) return
        var rootRect = typeof node.getBoundingClientRect === 'function'
          ? node.getBoundingClientRect()
          : null
        if (rootRect === null) return
        // Текущий подъём уже сдвинул блок вверх на это число пикселей — снимаем
        // его, чтобы мерить «естественное» место блока, а не результат прошлого
        // замера: иначе поправка копилась бы с каждым пересчётом.
        var current = parseFloat(node.style.getPropertyValue('--pg-lift')) || 0
        var naturalTop = rootRect.top + current
        var target = typeof layout.insetTop === 'number' ? layout.insetTop : 5
        var lift = 0
        // Прокрутка секции и «сырые» координаты вьюпорта: наш блок едет вместе
        // с содержимым, а сосед выше (шапка, строка New Session) живёт ВНЕ
        // прокручиваемой секции и стоит на месте. Поэтому разница их `rect`ов
        // зависит от `scrollTop`, и замер, сделанный на прокрученной секции
        // (например, по `resize`), уводил подъём в минус на весь `scrollTop`:
        // блок опускался на сотни пикселей и над ним оставалась пустота.
        // Ниже замер приводится к состоянию «секция не прокручена».
        var port = scrollportOf(node)
        var scroller = port === null ? null : port.scroller
        var scroll = scroller !== null && typeof scroller.scrollTop === 'number' ? scroller.scrollTop : 0
        var prev = neighbourAbove(nav)
        if (prev !== null && typeof prev.getBoundingClientRect === 'function') {
          var prevBottom = prev.getBoundingClientRect().bottom
          // Сосед внутри той же прокрутки едет вместе с нами — разница от неё
          // не зависит; сосед снаружи стоит на месте, и его надо сравнить с
          // нашим местом до прокрутки.
          var prevScrolls = scroller !== null
            && typeof scroller.contains === 'function'
            && scroller.contains(prev)
          var delta = naturalTop - prevBottom + (prevScrolls ? 0 : scroll)
          // Отрицательный подъём — это опускание: желаемый отступ больше
          // естественного, блок уступает себе место сверху и забирает его у
          // списка ниже (секция прокрутки растягивается).
          lift = Math.round(delta - target)
          if (!isFinite(lift)) lift = 0
          // Верхний край своей прокручиваемой секции — предел подъёма ВВЕРХ:
          // выше него блок обрезается (с 0.2.2 список живёт в `overflow-y:auto`,
          // и прокрутка не идёт в минус). Считается в тех же «непрокрученных»
          // координатах, что и разница выше.
          var clip = clipBoxOf(node)
          if (clip !== null) {
            var clipScroll = scroller !== null && clip.element === scroller ? scroll : 0
            var headroom = Math.floor(naturalTop - clip.top + clipScroll)
            if (!isFinite(headroom) || headroom < 0) headroom = 0
            if (lift > headroom) lift = headroom
          }
          // Опускание тоже ограничено: блок вправе уступить себе место сверху,
          // но не больше, чем просит сам (`insetTop`) плюс запас строки. Без
          // этого любая ошибка замера превращалась в сотни пикселей пустоты.
          var lowest = -(target + MAX_DROP)
          if (lift < lowest) lift = lowest
        }
        node.style.setProperty('--pg-lift', lift + 'px')
      }

      /** Снять прижатие: секция возвращается к штатной прокрутке ядра. */
      function releasePin() {
        var scroller = scrollerRef.current
        scrollerRef.current = null
        if (scroller !== null && scroller !== undefined) {
          scroller.style.removeProperty('--pg-grid-extent')
        }
      }

      /**
       * Переключить состояние прижатия, не дёргая рендер зря.
       * @param next - признак «прижато».
       */
      function setPinnedState(next) {
        if (pinnedRef.current === next) return
        pinnedRef.current = next
        setPinned(next)
      }

      /**
       * Прижатие сетки: решает, помещается ли она в секцию вместе со списком
       * workspace'ов, и записывает полосу в CSS-переменную секции.
       *
       * Полоса меряется по коробке сетки (см. `gridBand`), поэтому включает и
       * воздух под ней; регион workspace'ов получает остаток секции
       * (`calc(100cqh - полоса)`), и сумма содержимого ровно равна высоте
       * секции — прокручивать нечего, `scrollTop` остаётся нулём. Если сетка
       * выше секции (остаток меньше `MIN_REGION`), режим не включается: ядро
       * продолжает прокручивать список панелей, как и без плагина.
       * @param node - корень нашей записи либо null при размонтировании.
       */
      function applyPin(node) {
        var found = node === null || node === undefined ? null : scrollportOf(node)
        // Секция сменилась (или пропала) — снимаем переменную со старой.
        if (scrollerRef.current !== null && (found === null || found.scroller !== scrollerRef.current)) {
          releasePin()
        }
        if (found === null) {
          setPinnedState(false)
          return
        }
        var band = layoutRef.current.pinGrid === true ? gridBand(node, found.scroller) : null
        var limit = (found.scroller.clientHeight || 0) - MIN_REGION
        if (band === null || band > limit) {
          releasePin()
          setPinnedState(false)
          return
        }
        // Полоса меряется в координатах содержимого, а прижатая раскладка
        // начинается с его верха: если секцию успели прокрутить (например,
        // настройку включили после ручной прокрутки), сдвиг надо снять, иначе
        // полоса окажется больше сетки на величину прокрутки и между сеткой и
        // списком workspace'ов появится дыра.
        if (typeof found.scroller.scrollTop === 'number' && found.scroller.scrollTop !== 0) {
          found.scroller.scrollTop = 0
        }
        found.scroller.style.setProperty('--pg-grid-extent', band + 'px')
        scrollerRef.current = found.scroller
        setPinnedState(true)
      }

      /**
       * ref корня: подъём и прижатие пишутся в первый же кадр, без второго
       * рендера. Порядок важен: прижатие снимает восьмипиксельный зазор секции
       * и тем сдвигает естественное место блока, а `applyLift` мерит его заново,
       * поэтому после смены режима подъём считается ещё раз — сетка остаётся
       * ровно там, где стояла.
       */
      function attachRoot(node) {
        rootRef.current = node
        applyLift(node)
        applyPin(node)
        if (node !== null) applyLift(node)
      }

      // Пересчёт подъёма и прижатия: изменилось окно, набор панелей или раскладка.
      useEffect(function () {
        function remeasure() {
          applyLift(rootRef.current)
          applyPin(rootRef.current)
          applyLift(rootRef.current)
        }
        remeasure()
        window.addEventListener('resize', remeasure)
        return function () {
          window.removeEventListener('resize', remeasure)
        }
      }, [
        layout.hideNewSession, layout.insetTop, layout.insetBottom, layout.pinGrid,
        layout.cols, layout.rows, layout.cell, layout.gap, layout.showLabels,
        panels.length, pinned,
      ])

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

      /**
       * Трей не может оставаться открытым пустым: панель уехала в слот или
       * сменилось число слотов. Хук стоит до раннего возврата рейки, иначе
       * порядок хуков разошёлся бы между режимами сайдбара.
       */
      useEffect(function () {
        if (placement.overflow.length === 0) setTrayOpen(false)
      }, [placement.overflow.length])

      /**
       * Трей закрывается, когда из панели плагина выходят в беседу: выбор
       * панели трей больше не закрывает (иначе неудобно переключаться между
       * панелями), а вот возврат в беседу — закрывает. Переход «панель →
       * беседа» запоминается между рендерами.
       */
      var previousPanelRef = useRef(activePanel)
      useEffect(function () {
        var previous = previousPanelRef.current
        previousPanelRef.current = activePanel
        if (trayOpen !== true) return
        var wasPanel = typeof previous === 'string' && previous.length > 0
        var isConversation = activePanel === null
        if (wasPanel && isConversation) setTrayOpen(false)
      }, [activePanel, trayOpen])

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
            ctrlGap: prev.ctrlGap, ctrlGapLeft: prev.ctrlGapLeft, ctrlGapRight: prev.ctrlGapRight,
            insetTop: prev.insetTop, insetBottom: prev.insetBottom,
            glowPad: prev.glowPad, glowStrength: prev.glowStrength,
            showLabels: prev.showLabels, wrapLabels: prev.wrapLabels === true, compact: prev.compact,
            hideNewSession: prev.hideNewSession === true,
            trayCols: prev.trayCols,
            trayRows: prev.trayRows,
            trayCell: prev.trayCell,
            trayGap: prev.trayGap,
            alignX: prev.alignX,
            alignY: prev.alignY,
            labelFont: prev.labelFont,
            glyphSize: prev.glyphSize,
            lockSizes: prev.lockSizes === true,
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
        if (next.ctrlGap !== undefined) next.ctrlGap = clampInt(next.ctrlGap, LIMITS.ctrlGap, layoutRef.current.ctrlGap)
        if (next.ctrlGapLeft !== undefined) next.ctrlGapLeft = clampInt(next.ctrlGapLeft, LIMITS.ctrlGapLeft, layoutRef.current.ctrlGapLeft)
        if (next.ctrlGapRight !== undefined) next.ctrlGapRight = clampInt(next.ctrlGapRight, LIMITS.ctrlGapRight, layoutRef.current.ctrlGapRight)
        if (next.insetTop !== undefined) next.insetTop = clampInt(next.insetTop, LIMITS.insetTop, layoutRef.current.insetTop)
        if (next.insetBottom !== undefined) next.insetBottom = clampInt(next.insetBottom, LIMITS.insetBottom, layoutRef.current.insetBottom)
        if (next.glowPad !== undefined) next.glowPad = clampInt(next.glowPad, LIMITS.glowPad, layoutRef.current.glowPad)
        if (next.glowStrength !== undefined) next.glowStrength = clampInt(next.glowStrength, LIMITS.glowStrength, layoutRef.current.glowStrength)
        if (next.trayCols !== undefined) next.trayCols = clampInt(next.trayCols, LIMITS.trayCols, layoutRef.current.trayCols)
        if (next.trayRows !== undefined) next.trayRows = clampInt(next.trayRows, LIMITS.trayRows, layoutRef.current.trayRows)
        if (next.trayCell !== undefined) next.trayCell = clampInt(next.trayCell, LIMITS.trayCell, layoutRef.current.trayCell)
        if (next.trayGap !== undefined) next.trayGap = clampInt(next.trayGap, LIMITS.trayGap, layoutRef.current.trayGap)
        // Замочек связывает ИЗМЕНЕНИЯ, а не значения: +1 к одному размеру — это
        // +1 к другому, поэтому выставленная разница между кеглем и иконкой
        // сохраняется. Оба поля в одном патче (сброс раскладки) не синхронизируем:
        // там заданы оба значения сразу.
        if (next.labelFont !== undefined || next.glyphSize !== undefined) {
          var prevFont = layoutRef.current.labelFont
          var prevGlyph = layoutRef.current.glyphSize
          var linked = layoutRef.current.lockSizes === true
          if (next.labelFont !== undefined) {
            next.labelFont = clampInt(next.labelFont, LIMITS.labelFont, prevFont)
            if (linked && next.glyphSize === undefined) {
              next.glyphSize = clampInt(prevGlyph + (next.labelFont - prevFont), LIMITS.glyphSize, prevGlyph)
            }
          }
          if (next.glyphSize !== undefined) {
            next.glyphSize = clampInt(next.glyphSize, LIMITS.glyphSize, prevGlyph)
            if (linked && next.labelFont === undefined) {
              next.labelFont = clampInt(prevFont + (next.glyphSize - prevGlyph), LIMITS.labelFont, prevFont)
            }
          }
        }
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
          draft.insetTop = DEFAULTS.insetTop
          draft.insetBottom = DEFAULTS.insetBottom
          draft.glowPad = DEFAULTS.glowPad
          draft.glowStrength = DEFAULTS.glowStrength
          draft.showLabels = DEFAULTS.showLabels
          draft.compact = DEFAULTS.compact
          draft.hideNewSession = DEFAULTS.hideNewSession
          draft.trayCols = DEFAULTS.trayCols
          draft.trayRows = DEFAULTS.trayRows
          draft.trayCell = DEFAULTS.trayCell
          draft.trayGap = DEFAULTS.trayGap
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
          size: layout.glyphSize,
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
       * Трей: всё, что не поместилось в сетку — панели из `pool` (снятые «×»-ом
       * или выбранные как «не размещена») и те, кому не хватило слотов. Порядок
       * идёт по реестру (`computePlacement` обходит `panels`), поэтому трей не
       * перетасовывается между перерисовками.
       */
      var trayItems = placement.overflow

      var gridStyle = {
        '--pg-cols': String(layout.cols),
        '--pg-cell': layout.cell + 'px',
        '--pg-gap': layout.gap + 'px',
        '--pg-label-lines': String(labelLines(layout.cell, layout.labelFont)),
        '--pg-label-font': layout.labelFont + 'px',
      }
      /** До измерения (SSR, первый кадр) колонки задаёт CSS-правило через `--pg-cols`. */
      if (gridTrack !== null) {
        gridStyle.gridTemplateColumns = 'repeat(' + layout.cols + ',' + gridTrack + 'px)'
      }

      var rootProps = {
        className: 'pg-root',
        ref: attachRoot,
        style: {
          '--pg-inset-bottom': layout.insetBottom + 'px',
          // Зазоры колонки управления: между кнопками, до сетки слева и до
          // правой стенки. Правое поле — не отступ содержимого, а место под
          // стенку: оно сужает сетку, поэтому `useTrackWidth` пересчитывает
          // траки (за ним следит `ResizeObserver`).
          '--pg-ctrl-gap': layout.ctrlGap + 'px',
          '--pg-ctrl-gap-left': layout.ctrlGapLeft + 'px',
          '--pg-ctrl-gap-right': layout.ctrlGapRight + 'px',
          '--pg-glow-pad': layout.glowPad + 'px',
          '--pg-glow-strength': String(Math.round(layout.glowStrength) / 100),
          // Выравнивание содержимого плитки. Живёт на корне, а не на сетке:
          // переменные читают и плитки, и (через свои имена) панель трея.
          '--pg-tile-justify': JUSTIFY[layout.alignX],
          '--pg-tile-align': ALIGN_ITEMS[layout.alignY],
        },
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
      /**
       * Гейт переноса подписей: атрибут ставится только при включённой настройке,
       * поэтому по умолчанию разметка и вид прежние — однострочное многоточие.
       */
      if (layout.wrapLabels === true) rootProps['data-pg-wrap'] = 'true'
      /**
       * Гейт прижатия. Атрибут ставится ТОЛЬКО после живого замера: в SSR и в
       * первом кадре его нет, поэтому CSS-правила прижатия (высота полосы,
       * остаток секции, перенос точки отсчёта `100cqh`) не применяются, пока
       * сетка не измерена и не решено, что она помещается.
       */
      if (pinned === true) rootProps['data-pg-pin'] = 'true'

      return h('div', rootProps, [
        h('div', { className: 'pg-main', key: 'main' },
          h('div', {
            className: 'pg-grid',
            ref: gridRef,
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
          }, h(PgIcon, { name: 'edit', size: 16 })),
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
          }, h(PgIcon, { name: 'tune', size: 16 })),
          trayItems.length === 0 ? null : h('div', {
            key: 'tray',
            className: 'pg-btn pg-tray-btn',
            role: 'button',
            tabIndex: 0,
            title: t('grid.tray') + ' · ' + trayItems.length,
            'aria-label': t('grid.tray'),
            'aria-haspopup': 'dialog',
            'aria-expanded': trayOpen ? 'true' : 'false',
            'data-pg-tray-toggle': 'true',
            'data-pg-count': String(trayItems.length),
            'data-pg-on': trayOpen ? 'true' : undefined,
            onClick: function (event) {
              event.stopPropagation()
              setTrayOpen(function (prev) { return prev !== true })
            },
            onKeyDown: function (event) {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              event.stopPropagation()
              setTrayOpen(function (prev) { return prev !== true })
            },
          }, h(PgIcon, { name: 'tray', size: 16 }))),
        trayOpen && trayItems.length > 0 ? h(TrayPanel, {
          key: 'trayPanel',
          layout: layout,
          items: trayItems,
          t: t,
          editing: editing,
          showLabels: layout.showLabels,
          usePanelInfo: props.usePanelInfo,
          forward: forward,
          translate: props.pgTranslate,
          getAnchor: function () { return rootRef.current },
          onSelect: function (id) {
            props.pgSelect(id)
          },
          /** В панели плагина трей не закрывается мимоходным кликом. */
          panelActive: activePanel !== null && activePanel !== undefined,
          onClose: function () { setTrayOpen(false) },
          onDragStart: function (id) { setDragFrom({ kind: 'pool', id: id }) },
          onDragEnd: function () { setDragFrom(null); setDragOver(null) },
        }) : null,
        settingsOpen ? h(SettingsDialog, {
          key: 'settings',
          layout: layout,
          panels: panels,
          cells: placement.cells,
          trayCount: trayItems.length,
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
     * Таблица стилей плагина. Начало таблицы — структурные правила. Они не
     * спрашивают, КАКОЙ тег стоит прямым ребёнком списка панелей: до 0.2.2 им
     * была сама строка-кнопка (`nav > button.panelRow`), с 0.2.2 — обёртка
     * строки (`nav > div.panelEntry > button.panelRow`, и рядом с кнопкой лежит
     * ещё кнопка «открепить»). Поэтому правило сформулировано от структуры:
     * пока в `nav` есть наш маркер, каждый ПРЯМОЙ ребёнок без маркера внутри
     * скрыт, а тот, внутри которого маркер есть, растянут на всю ширину строки.
     * Одна и та же таблица работает на обеих разметках, а если ядро поменяет
     * разметку ещё раз — правила просто перестанут совпадать: нативные строки
     * вернутся рядом с сеткой. Это заметная, но безопасная деградация: ничего
     * лишнего не прячется, панели остаются доступны, ничего не падает.
     *
     * Пятое-шестое гасят штатную строку «New Session» — но только когда наша
     * запись стоит в режиме сетки и настройка включена (`data-pg-hide-new`),
     * поэтому иконка в рейке остаётся. Опора та же: публичный атрибут слота
     * сайдбара (`div[data-slot="sidebar"]`), структура «ряд перед рядом со
     * списком» (0.2.2) либо «кнопка перед nav» (до 0.2.2) и наш атрибут.
     * Hashed-классов и имён чужих плагинов здесь нет.
     *
     * Три правила в конце таблицы (после `nav…{margin-bottom:0}`) описывают
     * прижатие сетки и стоят на двух публичных крючках ядра — секции прокрутки
     * `[data-sidebar-scrollport]` и теге `nav` — плюс наш собственный
     * `data-pg-pin`. Они не отключают механизм ядра, а снимают его причину:
     * сумма содержимого секции сходится с её высотой, поэтому прокручивать
     * нечего, а список workspace'ов скроллится своим скроллером.
     *
     * Второе правило держит `display` нашей строки жёстко: чужая запись
     * панели может прятать «любую кнопку со своим глифом», пока ей нечего
     * показывать, а наш глиф-релей как раз несёт иконку такой записи внутри
     * сетки. Без `!important` одна чужая строка `display:none` гасит всю сетку
     * целиком. Там же гасится штатный фон строки — и обёртки, и самой кнопки:
     * в 0.2.2 акцент наведения/активности ядро рисует на внешнем `div`, коробка
     * которого не совпадает с коробкой блока (блок поднят на `--pg-lift`,
     * обёртка — нет), поэтому неугашённый фон давал ВТОРУЮ подсветку со сдвигом
     * и своим радиусом. Единственный акцент — `::before` корня сетки.
     */
    var CSS = [
      // Прямые дети списка панелей без нашего маркера — нативные строки (и
      // обёртки строк 0.2.2, и кнопка «ещё»): пока сетка в списке, их нет.
      'nav:has([data-pg-root="grid"]) > :not(:has([data-pg-root="grid"])){display:none !important}',
      // Наша строка (в 0.2.2 — обёртка `div`, до неё — сразу `button`) на всю ширину.
      // Здесь же гасится ШТАТНЫЙ акцент строки. В 0.2.2 подсветку наведения и
      // активной панели ядро рисует на обёртке (`nav > div:hover`,
      // `…‑Active`, `…:has(:focus-visible)` — у самой кнопки внутри обёртки фон
      // снят), а до 0.2.2 — на самой кнопке. Пока правило гасило только кнопку,
      // акцент рисовался ДВАЖДЫ двумя разными коробками: ядро — по обёртке
      // (она ниже и шире блока: `--pg-lift` поднимает наш блок на 12px, а
      // обёртка остаётся на месте), плагин — по `::before` блока. Разная высота,
      // разный радиус и сдвиг на 7px давали двойной контур, а полупрозрачный фон
      // обёртки подсвечивал ещё и зазоры между плитками — акцент читался кривым.
      // Теперь акцент один и он наш.
      'nav:has([data-pg-root="grid"]) > :has([data-pg-root="grid"]){display:flex !important;align-items:stretch;width:100%;min-width:0;box-sizing:border-box;background:transparent !important}',
      // Кнопка «открепить» — сосед нашей строки внутри обёртки: сетка занимает
      // строку целиком, откреплять в ней нечего. У нативных строк она остаётся,
      // но они скрыты целиком и до этого правила не доходят.
      'nav:has([data-pg-root="grid"]) > :has([data-pg-root="grid"]) > button:not(:has([data-pg-root="grid"])){display:none !important}',
      // Сама строка-кнопка: `width:100%` и без горизонтальных отступов — сетка
      // забирает всю внутреннюю ширину. В 0.2.2 справа 38px отдавались под кнопку
      // «открепить», из-за чего глифу доставалось 212px из 259.
      'nav:has([data-pg-root="grid"]) button:has([data-pg-root="grid"]){display:flex !important;align-items:stretch;width:100%;padding-left:0;padding-right:0;background:transparent !important}',
      // Глиф нашей строки — тоже на всю ширину, а чужая подпись строки скрыта.
      'nav:has([data-pg-root="grid"]) button:has([data-pg-root="grid"]) > span:has([data-pg-root="grid"]){flex:1 1 auto;width:100%;min-width:0;display:flex;align-items:stretch}',
      'nav:has([data-pg-root="grid"]) button:has([data-pg-root="grid"]) > span:not(:has([data-pg-root="grid"])){display:none}',
      // «New Session» до 0.2.2 — кнопка прямо перед `nav`.
      'div[data-slot="sidebar"]:has([data-pg-root="grid"][data-pg-hide-new="true"]) > div > button:has(+ nav){display:none !important}',
      // «New Session» с 0.2.2 — ряд `div`, а `nav` живёт в следующем ряду секции прокрутки.
      'div[data-slot="sidebar"]:has([data-pg-root="grid"][data-pg-hide-new="true"]) > div > div:has(+ div nav){display:none !important}',
      '[data-pg-root]{box-sizing:border-box;font:inherit;font-size:12px;color:var(--dsw-alias-label-primary)}',
      // Горизонталь: ширина блока — ровно внутренняя ширина строки (`width:100%`),
      // без отрицательных полей. До 0.2.2 сетка выходила в 12px полей навигации,
      // но с 0.2.2 строка-кнопка сама отдаёт всю ширину (мы убрали её
      // `padding-left/right`), поэтому компенсировать больше нечего: блок стоит
      // ровно по строке, а строка — по ширине списка панелей.
      //
      // Вертикаль: 5px `padding` строки сверху и снизу — единственный собственный
      // отступ блока. Верхний съедается (`margin-top`), а вместе с ним и воздух,
      // который делает зазоры несимметричными: сколько именно — считает
      // `--pg-lift` по реально видимой границе соседа сверху (см. `applyLift`).
      // Внизу остаётся настраиваемый `--pg-inset-bottom` (5px по умолчанию) —
      // столько же, сколько под пилюлей Tasks.
      '.pg-root{position:relative;display:flex;align-items:center;gap:var(--pg-ctrl-gap-left,6px);width:100%;min-width:0;margin:calc(-7px - var(--pg-lift,0px)) 0 calc(var(--pg-inset-bottom,5px) - 12px)}',
      // Подсветка наведения. Штатная красит коробку строки-кнопки — она больше
      // блока (у строки есть вертикальный `padding` и она выше сетки на
      // `--pg-lift`), поэтому свечение «уезжало» вниз и обрезалось по краям
      // плиток. Гасим штатный фон (правилом структуры выше) и рисуем свой ровно
      // по коробке блока.
      //
      // Яркость — это альфа заливки: токен хоста полупрозрачный (15%), и наращивать
      // её прозрачностью нельзя, зато relative color syntax умеет масштабировать
      // альфу источника: 100% = как в теме, 400% = вчетверо плотнее. Первая строка —
      // фолбэк для браузеров без `rgb(from …)`.
      '.pg-root::before{content:"";position:absolute;inset:calc(-1 * var(--pg-glow-pad,6px));z-index:-1;border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-interactive-bg-hover);opacity:0;pointer-events:none;transition:opacity .1s ease-in-out}',
      '.pg-root::before{background:rgb(from var(--dsw-alias-interactive-bg-hover) r g b / min(1,calc(alpha * var(--pg-glow-strength,1))))}',
      '.pg-root:hover::before{opacity:1}',
      'nav:has([data-pg-root="grid"]){margin-bottom:0}',
      // ── Прижатие сетки (настройка «не прокручивать сетку») ──────────────
      // Гейт — наш собственный атрибут `data-pg-pin`, который ставится ТОЛЬКО
      // после живого замера. Без него (SSR, первый кадр, рейка, выключенная
      // настройка, сетка выше секции) ни одно правило не совпадает, и разметка
      // секции остаётся штатной: ядро прокручивает список панелей, как раньше.
      //
      // 1. Два зазора ядра (8px над списком и 2px под ним) были воздухом вокруг
      //    навигации; теперь этот воздух считает сам блок сетки
      //    (`insetTop`/`insetBottom`), а лишние 10px не дали бы сумме
      //    содержимого сойтись с высотой секции.
      '[data-sidebar-scrollport]:has(> nav [data-pg-pin="true"]){grid-template-rows:0 max-content 0 max-content}',
      // 2. Список панелей получает ровно занятую полосу — туда же уезжает и
      //    воздух под сеткой. Число (`--pg-grid-extent`) пишет браузерная
      //    половина по замеру коробки сетки; без переменной остаётся `auto`,
      //    то есть штатная высота по содержимому.
      '[data-sidebar-scrollport]:has(> nav [data-pg-pin="true"]) > nav{box-sizing:border-box;height:var(--pg-grid-extent,auto)}',
      // 3. Регион workspace'ов забирает остаток секции и САМ становится точкой
      //    отсчёта `100cqh` для всего внутри (`container-type:size`). Без
      //    переноса вложенные секции — ядро и сторонние плагины — считают себя
      //    от полной высоты секции, не помещаются в остаток и обрезаются
      //    родителем с `overflow:hidden` вместо того, чтобы сжаться и
      //    прокрутиться своим скроллером.
      '[data-sidebar-scrollport]:has(> nav [data-pg-pin="true"]) > :not(nav){height:calc(100cqh - var(--pg-grid-extent,0px));container-type:size}',
      // Воздух под кнопкой New Session (12px) ужимается не полем, а подъёмом
      // блока: `--pg-lift` считается от её видимой границы, поэтому сетка встаёт
      // к ней ровно на `insetTop` и без поля, которое надо было бы подгонять под
      // разметку ядра. Правило про `margin-bottom` 12px → 4px (до 0.2.2) убрано
      // вместе со старой разметкой: в 0.2.2 у ряда New Session вертикальных
      // полей нет вовсе.
      '.pg-rail{display:inline-flex;align-items:center;justify-content:center;color:inherit;cursor:pointer}',
      '.pg-main{position:relative;flex:1 1 auto;min-width:0}',
      '.pg-grid{display:grid;grid-template-columns:repeat(var(--pg-cols,2),minmax(0,1fr));grid-auto-rows:var(--pg-cell,34px);gap:var(--pg-gap,4px)}',
      '.pg-tile{box-sizing:border-box;position:relative;width:100%;height:100%;display:flex;align-items:var(--pg-tile-align,center);justify-content:var(--pg-tile-justify,center);gap:5px;min-width:0;padding:0 4px;border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.pg-tile:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.pg-tile:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:-1px}',
      '.pg-tile[data-pg-active="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l3)}',
      '.pg-tile[data-pg-drag="true"]{opacity:.4}',
      '.pg-empty{border-color:transparent;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:default}',
      '.pg-root[data-pg-editing="true"] .pg-empty{border-style:dashed;border-color:var(--dsw-alias-border-l3)}',
      '.pg-drop{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 1px var(--dsw-alias-brand-primary) inset}',
      '.pg-tile-text{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:var(--pg-label-font,11px);line-height:1.15}',
      // Перенос подписей: строк ровно столько, сколько влезает по высоте ряда
      // (`--pg-label-lines` считает браузерная половина из `cell`), остаток
      // обрезает многострочный clamp — тоже с многоточием.
      '[data-pg-wrap="true"] .pg-tile-text{white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:var(--pg-label-lines,2)}',
      '.pg-tray[data-pg-wrap="true"] .pg-tile-text{white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:var(--pg-tray-label-lines,1)}',
      // Кадр глифа: чужая панель получает коробку размером с иконку, поэтому
      // её `width:100%` (в ядре это `auto`) не растягивается на всю плитку и
      // не выдавливает подпись. Размер ставится инлайном из пропса `size`.
      '.pg-glyph{flex:none;display:inline-flex;align-items:center;justify-content:center}',
      '.pg-glyph>*{max-width:100%;max-height:100%}',
      // Иконка, нарисованная с собственным размером (не все панели слушают
      // `size`), не должна вылезать из кадра: при уменьшении размера иконки
      // это был бы единственный глиф, торчащий в подпись.
      '.pg-glyph svg{max-width:100%;max-height:100%}',
      '.pg-mono{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:4px;background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));font-size:9px;font-weight:600;flex:none}',
      '.pg-remove{position:absolute;top:-4px;right:-4px;width:14px;height:14px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1));border:.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.pg-remove:hover{color:var(--dsw-alias-state-error-primary)}',
      '.pg-controls{flex:none;display:flex;flex-direction:column;gap:var(--pg-ctrl-gap,4px);margin-right:var(--pg-ctrl-gap-right,0px)}',
      '.pg-btn{box-sizing:border-box;width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      // Кнопки закрытия в шапках портальных панелей остаются компактными: крупный
      // размер — для колонки управления сеткой, а не для крестиков.
      '.pg-tray-head .pg-btn,.pg-modal-head .pg-btn{width:20px;height:20px;border-radius:5px}',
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
      // Трей: кнопка со счётчиком и панель поверх сайдбара. Высоты у панели нет
      // (её даёт содержимое), предел ставится только краем окна и `trayRows`.
      '.pg-tray-btn{position:relative}',
      '.pg-tray-btn[data-pg-count]::after{content:attr(data-pg-count);position:absolute;top:-3px;right:-3px;min-width:13px;height:13px;padding:0 3px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;border-radius:999px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary-invert);font-size:9px;font-weight:600;line-height:1;font-variant-numeric:tabular-nums}',
      '.pg-tray{box-sizing:border-box;position:fixed;z-index:1040;display:flex;flex-direction:column;gap:6px;padding:8px;overflow:hidden;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;box-shadow:0 16px 48px #00000059;font:inherit;font-size:12px}',
      '.pg-tray-head{display:flex;align-items:center;gap:6px;flex:none;min-width:0}',
      '.pg-tray-title{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:11px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--dsw-alias-label-secondary)}',
      '.pg-tray-num{flex:none;font-size:10px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}',
      '.pg-tray-grid{display:grid;grid-template-columns:repeat(var(--pg-tray-cols,4),minmax(0,1fr));grid-auto-rows:var(--pg-tray-cell,30px);gap:var(--pg-tray-gap,4px);align-content:start;min-height:0;flex:0 1 auto;padding-right:1px;overflow-x:hidden;overflow-y:auto}',
      '.pg-tray-item{box-sizing:border-box;display:flex;align-items:var(--pg-tray-align,center);justify-content:var(--pg-tray-justify,center);gap:5px;min-width:0;padding:0 4px;overflow:hidden;border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.pg-tray-item:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.pg-tray-item:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:-1px}',
      '.pg-tray-item[data-pg-active="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l3)}',
      '.pg-backdrop{position:fixed;inset:0;z-index:1100;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,#000 34%,transparent)}',
      '.pg-modal{box-sizing:border-box;width:min(540px,calc(100vw - 28px));max-height:min(82vh,660px);display:flex;flex-direction:column;background:linear-gradient(var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1)),var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1))),var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border:.5px solid var(--dsw-alias-border-l2);border-radius:12px;box-shadow:0 16px 48px #00000059;font-size:13px;outline:none}',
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
      // Сегменты выравнивания: три значения в одной рамке, выбранное
      // подсвечено акцентом. Высота 22px — как у чипов и свитча в строке.
      '.pg-seg{display:inline-flex;flex:none;box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;overflow:hidden}',
      '.pg-seg-item{box-sizing:border-box;height:22px;display:inline-flex;align-items:center;justify-content:center;padding:0 9px;border-left:.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1;cursor:pointer;white-space:nowrap}',
      '.pg-seg-item:first-child{border-left:0}',
      '.pg-seg-item:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.pg-seg-item[data-pg-on="true"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);color:var(--dsw-alias-brand-primary)}',
      '.pg-seg-item:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:-2px}',
      '.pg-input{box-sizing:border-box;width:74px;font:inherit;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;padding:4px 8px;outline:none}',
      '.pg-input:focus-visible{border-color:var(--dsw-alias-brand-primary)}',
      '.pg-switch{box-sizing:border-box;width:34px;height:18px;flex:none;border-radius:999px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);cursor:pointer;padding:1px;display:flex;align-items:center}',
      '.pg-switch[data-pg-on="true"]{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}',
      '.pg-switch-knob{width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-label-primary);transition:transform .12s ease-in-out}',
      '.pg-switch[data-pg-on="true"] .pg-switch-knob{transform:translateX(16px);background:var(--dsw-alias-bg-base)}',
      '.pg-section{position:relative;margin-top:10px;border-top:.5px solid var(--dsw-alias-border-l1);padding-top:8px}',
      '.pg-section:first-child{margin-top:0;border-top:0;padding-top:0}',
      '.pg-section-head{display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer;padding:3px 4px;margin:0 -4px;border-radius:6px;user-select:none}',
      '.pg-section-head:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.pg-section-head:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:1px}',
      '.pg-section-chevron{position:absolute;left:-14px;top:4px;display:inline-flex;align-items:center;justify-content:center;width:12px;height:12px;color:var(--dsw-alias-label-secondary);opacity:.7}',
      '.pg-section-head:hover .pg-section-chevron{opacity:1}',
      '.pg-section-chevron svg{transition:transform .12s ease-in-out}',
      '.pg-section[data-pg-open="true"] .pg-section-chevron svg{transform:rotate(90deg)}',
      '.pg-section-title{flex:0 1 auto;min-width:0}',
      '.pg-section-sum{flex:1 1 auto;text-align:right;font-weight:400;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-left:8px}',
      '.pg-section-body{margin-top:6px}',
      '.pg-section-body[hidden]{display:none}',
      '.pg-presets{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 2px}',
      '.pg-chip{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;height:24px;padding:0 11px;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1;cursor:pointer;white-space:nowrap}',
      '.pg-chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.pg-chip[data-pg-on="true"]{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent)}',
      '.pg-chip:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:1px}',
      '.pg-chip-action{border-style:dashed}',
      '.pg-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}',
      '.pg-muted{color:var(--dsw-alias-label-secondary);font-size:12px}',
      '.pg-hint{margin-top:3px;line-height:1.5}',
      '.pg-place-list{margin-top:6px;display:flex;flex-direction:column;gap:5px;max-height:190px;overflow:auto;padding-right:2px}',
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
