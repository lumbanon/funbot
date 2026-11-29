// The Canva-style text editor: text boxes the visitor adds, drags around the live preview, resizes
// from the corner and styles. The boxes are drawn into the GIF by animate.js (drawText); here we only
// keep the list and draw the handles over the preview (plain HTML, so they never end up in the GIF).
import { FONTS, TEXT_ANIMS, TEXT_COLORS, TEXT_STYLES, newText, textBounds } from './animate.js'

const MAX_TEXTS = 6
const SNAP = 0.025 // how close to the middle (a share of the frame) before a box snaps to it
const MIN_SIZE = 0.04
const MAX_SIZE = 0.3

const $ = (selector) => document.querySelector(selector)
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/**
 * live: the preview canvas. onChange(): called after any edit, so the page can redraw a still preview.
 * Returns { list, refresh }: list() is the text boxes, in drawFrame's shape; refresh() re-places the handles.
 */
export function createTextEditor({ live, onChange }) {
  const els = {
    stage: $('#stage'),
    layer: $('#text-layer'),
    guideV: $('#text-layer .guide-v'),
    guideH: $('#text-layer .guide-h'),
    add: $('#add-text'),
    help: $('#text-help'),
    tabs: $('#text-tabs'),
    editor: $('#text-editor'),
    input: $('#text-input'),
    fonts: $('#t-fonts'),
    size: $('#t-size'),
    colors: $('#t-colors'),
    styles: $('#t-styles'),
    anims: $('#t-anims'),
    center: $('#t-center'),
    copy: $('#t-copy'),
    remove: $('#t-delete'),
    done: $('#t-done'),
  }
  const measureCtx = document.createElement('canvas').getContext('2d')
  const boxes = new Map() // id -> the handle element over the preview

  let texts = [] // { id, ...newText() }
  let selected = null // an id
  let nextId = 1
  let drag = null

  const current = () => texts.find((t) => t.id === selected) || null

  // -- the editor's choices ------------------------------------------------------------------------

  const pills = (name, entries, extra = () => '') =>
    entries.map(([id, label]) => `<label class="pill"><input type="radio" name="${name}" value="${id}" /><span${extra(id)}>${label}</span></label>`).join('')
  els.fonts.innerHTML = pills('t-font', Object.entries(FONTS).map(([id, f]) => [id, f.label]), (id) => ` style="font-family: '${FONTS[id].family}'"`)
  els.styles.innerHTML = pills('t-style', Object.entries(TEXT_STYLES))
  els.anims.innerHTML = pills('t-anim', Object.entries(TEXT_ANIMS))
  els.colors.innerHTML =
    Object.entries(TEXT_COLORS)
      .map(
        ([value, label]) =>
          `<label class="swatch" title="${label}"><input type="radio" name="t-color" value="${value}" aria-label="${label}" /><span style="background: ${value === 'rainbow' ? 'conic-gradient(#ff5a4e, #ffe27a, #7be08a, #6cc4ff, #c58bff, #ff5a4e)' : value}"></span></label>`,
      )
      .join('') +
    `<label class="swatch swatch-any" title="Any colour"><input id="t-any-color" type="color" value="#ff9f43" aria-label="Pick any colour" /><span>+</span></label>`
  const anyColor = $('#t-any-color')

  function loadFont(L) {
    if (!document.fonts) return
    document.fonts
      .load((FONTS[L.font] ?? FONTS.clean).css(40), L.text || 'Text')
      .then(() => {
        placeAll()
        onChange()
      })
      .catch(() => {})
  }

  // -- keeping everything in step ------------------------------------------------------------------

  function fillEditor() {
    const L = current()
    els.editor.hidden = !L
    els.stage.closest('.live')?.classList.toggle('editing', !!L)
    if (!L) return
    if (document.activeElement !== els.input) els.input.value = L.text
    els.size.value = String(L.size)
    for (const [name, value] of [
      ['t-font', L.font],
      ['t-style', L.style],
      ['t-anim', L.anim],
      ['t-color', L.color],
    ]) {
      for (const input of document.querySelectorAll(`input[name="${name}"]`)) input.checked = input.value === value
    }
    if (!(L.color in TEXT_COLORS)) anyColor.value = L.color
    anyColor.closest('.swatch').classList.toggle('on', !(L.color in TEXT_COLORS))
  }

  function renderTabs() {
    els.tabs.innerHTML = texts
      .map(
        (L, i) =>
          `<button type="button" class="text-tab${L.id === selected ? ' on' : ''}" data-id="${L.id}" aria-pressed="${L.id === selected}">${escapeHtml(L.text.trim() || `Text ${i + 1}`)}</button>`,
      )
      .join('')
    els.add.disabled = texts.length >= MAX_TEXTS
    els.help.textContent = texts.length
      ? 'Drag a text on the preview to move it, or its corner to resize. Double-tap to edit the words.'
      : 'Add words to your GIF, then drag them anywhere on the preview.'
  }

  /** Line the handle layer up with the picture inside the preview canvas (which is fitted, not stretched). */
  function placeLayer() {
    const cw = live.width
    const ch = live.height
    if (!cw || !ch) return
    const r = live.getBoundingClientRect()
    const s = els.stage.getBoundingClientRect()
    const k = Math.min(r.width / cw, r.height / ch)
    const w = cw * k
    const h = ch * k
    Object.assign(els.layer.style, {
      left: `${r.left - s.left + (r.width - w) / 2}px`,
      top: `${r.top - s.top + (r.height - h) / 2}px`,
      width: `${w}px`,
      height: `${h}px`,
    })
  }

  /** Create, update or remove the handles - updated in place, so a drag in progress is never interrupted. */
  function placeAll() {
    placeLayer()
    const w = live.width
    const h = live.height
    for (const [id, el] of boxes) {
      if (!texts.some((t) => t.id === id)) {
        el.remove()
        boxes.delete(id)
      }
    }
    for (const L of texts) {
      let el = boxes.get(L.id)
      if (!el) {
        el = document.createElement('div')
        el.className = 'tbox'
        el.tabIndex = 0
        el.setAttribute('role', 'button')
        el.dataset.id = L.id
        el.innerHTML = '<span class="tbox-resize" data-resize aria-hidden="true"></span>'
        els.layer.append(el)
        boxes.set(L.id, el)
      }
      const b = textBounds(measureCtx, L, w, h)
      Object.assign(el.style, {
        left: `${(b.x / w) * 100}%`,
        top: `${(b.y / h) * 100}%`,
        width: `${(b.width / w) * 100}%`,
        height: `${(b.height / h) * 100}%`,
      })
      el.classList.toggle('on', L.id === selected)
      el.setAttribute('aria-label', `Text “${L.text.trim() || 'empty'}”: drag or use the arrow keys to move it, Enter to edit`)
    }
  }

  function changed({ tabs = true } = {}) {
    if (tabs) renderTabs()
    fillEditor()
    placeAll()
    onChange()
  }

  function select(id) {
    selected = id
    changed()
  }

  // -- adding, editing, removing -------------------------------------------------------------------

  function add(fields) {
    if (texts.length >= MAX_TEXTS) return
    // the first one goes near the bottom like a classic caption; later ones step down from the middle
    const y = texts.length === 0 ? 0.85 : clamp(0.3 + 0.12 * (texts.length - 1), 0.1, 0.9)
    const L = { ...newText({ text: texts.length === 0 ? 'Happy Friday!' : 'Your text', y }), ...fields, id: nextId++ }
    texts.push(L)
    loadFont(L)
    select(L.id)
    els.input.focus()
    els.input.select()
  }

  els.add.addEventListener('click', () => add())

  els.tabs.addEventListener('click', (e) => {
    const tab = e.target.closest('.text-tab')
    if (tab) select(Number(tab.dataset.id))
  })

  els.editor.addEventListener('input', (e) => {
    const L = current()
    if (!L) return
    const el = e.target
    e.stopPropagation() // the main form doesn't need to know
    if (el === els.input) L.text = el.value
    else if (el === els.size) L.size = Number(el.value)
    else if (el === anyColor) L.color = el.value
    else if (el.name === 't-font') {
      L.font = el.value
      loadFont(L)
    } else if (el.name === 't-color') L.color = el.value
    else if (el.name === 't-style') L.style = el.value
    else if (el.name === 't-anim') L.anim = el.value
    changed({ tabs: el === els.input })
  })
  // choosing "Any colour" again with the same value still picks it
  anyColor.addEventListener('click', () => {
    const L = current()
    if (L) {
      L.color = anyColor.value
      changed({ tabs: false })
    }
  })
  els.editor.addEventListener('change', (e) => e.stopPropagation())
  els.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault() // don't submit the form
      boxes.get(selected)?.focus()
    }
  })

  function remove(id) {
    const i = texts.findIndex((t) => t.id === id)
    if (i < 0) return
    texts.splice(i, 1)
    selected = texts[Math.min(i, texts.length - 1)]?.id ?? null
    changed()
  }

  els.center.addEventListener('click', () => {
    const L = current()
    if (L) {
      L.x = 0.5
      changed({ tabs: false })
    }
  })
  els.copy.addEventListener('click', () => {
    const L = current()
    if (L) add({ ...L, x: clamp(L.x + 0.04, 0, 1), y: clamp(L.y + 0.06, 0, 1) })
  })
  els.remove.addEventListener('click', () => remove(selected))
  els.done.addEventListener('click', () => select(null))

  // -- dragging on the preview ---------------------------------------------------------------------

  function showGuides(v, h) {
    els.guideV.hidden = !v
    els.guideH.hidden = !h
  }

  els.layer.addEventListener('pointerdown', (e) => {
    const box = e.target.closest('.tbox')
    if (!box) {
      if (e.target === els.layer && selected !== null) select(null) // a tap on the picture: done editing
      return
    }
    const L = texts.find((t) => t.id === Number(box.dataset.id))
    if (!L) return
    e.preventDefault()
    if (selected !== L.id) select(L.id)
    box.setPointerCapture(e.pointerId)
    const r = els.layer.getBoundingClientRect()
    const cx = r.left + L.x * r.width
    const cy = r.top + L.y * r.height
    drag = {
      L,
      box,
      id: e.pointerId,
      resize: 'resize' in e.target.dataset,
      startX: e.clientX,
      startY: e.clientY,
      x0: L.x,
      y0: L.y,
      size0: L.size,
      cx,
      cy,
      d0: Math.max(8, Math.hypot(e.clientX - cx, e.clientY - cy)),
      moved: false,
    }
  })

  els.layer.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const r = els.layer.getBoundingClientRect()
    const { L } = drag
    if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 3) drag.moved = true
    if (drag.resize) {
      L.size = clamp(drag.size0 * (Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) / drag.d0), MIN_SIZE, MAX_SIZE)
    } else {
      let x = clamp(drag.x0 + (e.clientX - drag.startX) / r.width, 0, 1)
      let y = clamp(drag.y0 + (e.clientY - drag.startY) / r.height, 0, 1)
      const snapX = Math.abs(x - 0.5) < SNAP
      const snapY = Math.abs(y - 0.5) < SNAP
      if (snapX) x = 0.5
      if (snapY) y = 0.5
      showGuides(snapX, snapY)
      L.x = x
      L.y = y
    }
    changed({ tabs: false })
  })

  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return
    drag = null
    showGuides(false, false)
  }
  els.layer.addEventListener('pointerup', endDrag)
  els.layer.addEventListener('pointercancel', endDrag)

  els.layer.addEventListener('dblclick', (e) => {
    if (!e.target.closest('.tbox')) return
    els.input.focus()
    els.input.select()
  })

  els.layer.addEventListener('keydown', (e) => {
    const box = e.target.closest('.tbox')
    if (!box) return
    const L = texts.find((t) => t.id === Number(box.dataset.id))
    if (!L) return
    const step = e.shiftKey ? 0.05 : 0.01
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (moves[e.key]) {
      e.preventDefault()
      L.x = clamp(L.x + moves[e.key][0], 0, 1)
      L.y = clamp(L.y + moves[e.key][1], 0, 1)
      selected = L.id
      changed({ tabs: false })
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      select(L.id)
      els.input.focus()
      els.input.select()
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      remove(L.id)
    } else if (e.key === 'Escape') {
      select(null)
    }
  })
  els.layer.addEventListener('focusin', (e) => {
    const box = e.target.closest('.tbox')
    if (box && Number(box.dataset.id) !== selected) select(Number(box.dataset.id))
  })

  new ResizeObserver(placeLayer).observe(live)
  window.addEventListener('resize', placeLayer)
  document.fonts?.addEventListener?.('loadingdone', () => {
    placeAll()
    onChange()
  })

  renderTabs()
  return {
    list: () => texts,
    refresh: placeAll,
    /** Wait for every font in use, so the GIF's frames get the real letters. */
    fontsReady: () =>
      Promise.all(texts.map((L) => document.fonts?.load((FONTS[L.font] ?? FONTS.clean).css(40), L.text || 'Text'))).catch(() => {}),
  }
}
