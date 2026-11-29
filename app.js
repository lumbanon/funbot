// Fun Bot: a photo in, a looping GIF out - entirely in this browser. Nothing is uploaded anywhere.
import { FILTERS, SPEEDS, STYLES, drawFrame, frameSize } from './animate.js'
import { createTextEditor } from './texts.js'

const FRAMES = 24
const MAX_FILE_MB = 20
const PREVIEW_SIZE = 300 // the live preview's longer side, in pixels

const $ = (selector) => document.querySelector(selector)
const els = {
  form: $('#maker'),
  file: $('#photo'),
  drop: $('#drop'),
  dropText: $('#drop-text'),
  preview: $('#preview'),
  styles: $('#styles'),
  custom: $('#custom'),
  filters: $('#filters'),
  liveBox: $('#live-box'),
  live: $('#live'),
  liveNote: $('#live-note'),
  generate: $('#generate'),
  status: $('#status'),
  progress: $('#progress'),
  result: $('#result'),
  gif: $('#gif'),
  meta: $('#gif-meta'),
  download: $('#download'),
  share: $('#share'),
  again: $('#again'),
  error: $('#error'),
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

let picture = null // the decoded photo
let pictureName = 'photo'
let gifUrl = null
let gifFile = null
let busy = false

// -- the choices ---------------------------------------------------------------------------------

els.styles.innerHTML = Object.entries(STYLES)
  .map(
    ([id, s], i) => `
    <label class="chip${id === 'custom' ? ' chip-custom' : ''}">
      <input type="radio" name="style" value="${id}" ${i === 0 ? 'checked' : ''} />
      <span class="chip-label">${s.label}${s.trend ? ' <span class="chip-tag">Trending</span>' : ''}</span>
      <span class="chip-hint">${s.hint}</span>
    </label>`,
  )
  .join('')

els.filters.innerHTML = Object.entries(FILTERS)
  .map(
    ([id, label]) =>
      `<label class="pill"><input type="radio" name="filter" value="${id}" ${id === 'none' ? 'checked' : ''} /><span>${label}</span></label>`,
  )
  .join('')

/** Everything chosen in the form, in the shape drawFrame() takes. */
function options() {
  const f = new FormData(els.form)
  const num = (name) => Number(f.get(name))
  return {
    style: f.get('style'),
    custom: {
      sway: num('sway'),
      bounce: num('bounce'),
      zoom: num('zoom'),
      tilt: num('tilt'),
      shake: num('shake'),
      effect: f.get('effect'),
      letterbox: f.get('letterbox') === 'on',
    },
    filter: f.get('filter'),
    texts: textEditor.list(),
    delay: SPEEDS[f.get('speed')] ?? SPEEDS.normal,
    longest: num('size'),
  }
}

function sliderWord(value) {
  if (value === 0) return 'off'
  if (value <= 0.35) return 'a little'
  if (value <= 0.7) return 'some'
  return 'lots'
}

function syncControls() {
  const o = options()
  els.custom.hidden = o.style !== 'custom'
  for (const name of ['sway', 'bounce', 'zoom', 'tilt', 'shake']) $(`#o-${name}`).textContent = sliderWord(o.custom[name])
  drawStill()
}
els.form.addEventListener('input', syncControls)
els.form.addEventListener('change', syncControls)

// -- the live preview ----------------------------------------------------------------------------

let liveCtx = null
const textEditor = createTextEditor({ live: els.live, onChange: () => drawStill() })

function setupPreview() {
  const [w, h] = frameSize(picture, PREVIEW_SIZE)
  const scale = Math.min(2, window.devicePixelRatio || 1)
  els.live.width = Math.round(w * scale)
  els.live.height = Math.round(h * scale)
  els.live.style.aspectRatio = `${w} / ${h}`
  liveCtx = els.live.getContext('2d')
  els.liveBox.hidden = false
  textEditor.refresh()
  els.liveNote.textContent = reducedMotion.matches
    ? 'Preview (still, because your device asks for less motion) · the GIF will move'
    : 'Live preview · changes show as you make them'
}

function drawAt(t) {
  if (!picture || !liveCtx) return
  drawFrame(liveCtx, picture, t, els.live.width, els.live.height, options())
}

// with reduced motion the preview holds one frame and redraws only when something changes
function drawStill() {
  if (reducedMotion.matches) drawAt(0.25)
}

function loop(now) {
  if (picture && !reducedMotion.matches) {
    const o = options()
    const length = FRAMES * o.delay
    // the same frames the GIF will have, at the same speed
    drawAt(Math.floor(((now % length) / length) * FRAMES) / FRAMES)
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

// -- choosing a photo ----------------------------------------------------------------------------

function showError(message) {
  els.error.textContent = message
  els.error.hidden = !message
}

async function decode(file) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      /* some browsers can't decode every type this way: fall back to an <img> */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function choose(file) {
  showError('')
  if (!file) return
  if (!file.type.startsWith('image/')) return showError('That isn’t a picture. Choose a JPG, PNG or WebP photo.')
  if (file.size > MAX_FILE_MB * 1024 * 1024) return showError(`That photo is over ${MAX_FILE_MB} MB. Choose a smaller one.`)
  let decoded
  try {
    decoded = await decode(file)
  } catch {
    return showError('This browser couldn’t open that picture. Try a JPG or PNG.')
  }
  if (decoded.width < 64 || decoded.height < 64) {
    return showError('That picture is very small. Choose one at least 64 pixels on each side.')
  }
  picture = decoded
  pictureName = file.name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').slice(0, 40) || 'photo'
  const url = URL.createObjectURL(file)
  els.preview.onload = () => URL.revokeObjectURL(url)
  els.preview.src = url
  els.preview.hidden = false
  els.drop.classList.add('has-photo')
  els.dropText.textContent = 'Tap to choose another photo'
  els.generate.disabled = false
  setupPreview()
  syncControls()
  setStatus('Pick a style or mix your own, then make your GIF.')
}

els.file.addEventListener('change', () => choose(els.file.files[0]))
for (const type of ['dragenter', 'dragover']) {
  els.drop.addEventListener(type, (e) => {
    e.preventDefault()
    els.drop.classList.add('dragging')
  })
}
for (const type of ['dragleave', 'drop']) {
  els.drop.addEventListener(type, () => els.drop.classList.remove('dragging'))
}
els.drop.addEventListener('drop', (e) => {
  e.preventDefault()
  choose(e.dataTransfer.files[0])
})
document.addEventListener('paste', (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'))
  if (item) choose(item.getAsFile())
})

// -- making the GIF ------------------------------------------------------------------------------

function setStatus(text, progress = null) {
  els.status.textContent = text
  els.progress.hidden = progress === null
  if (progress !== null) els.progress.value = progress
}

function renderFrames(o) {
  const [w, h] = frameSize(picture, o.longest)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingQuality = 'high'
  const frames = []
  for (let i = 0; i < FRAMES; i++) {
    drawFrame(ctx, picture, i / FRAMES, w, h, o)
    frames.push(ctx.getImageData(0, 0, w, h).data.buffer)
  }
  return { frames, width: w, height: h, delay: o.delay }
}

/** Encode in a background thread; if this browser can't run one, encode here instead. */
function encode(job) {
  const here = () => import('./encoder.js').then(({ encode }) => encode(job, (p) => setStatus('Making your GIF…', p)))
  return new Promise((resolve, reject) => {
    let worker
    try {
      worker = new Worker(new URL('./encoder.js', import.meta.url), { type: 'module' })
    } catch {
      return here().then(resolve, reject)
    }
    worker.onmessage = ({ data }) => {
      if (data.progress !== undefined) setStatus('Making your GIF…', data.progress)
      if (data.gif) {
        worker.terminate()
        resolve(new Uint8Array(data.gif))
      }
      if (data.error) {
        worker.terminate()
        reject(new Error(data.error))
      }
    }
    worker.onerror = (e) => {
      e.preventDefault()
      worker.terminate()
      here().then(resolve, reject)
    }
    // copied, not transferred: if the worker fails to start, the frames are still here to encode on this page
    worker.postMessage(job)
  })
}

function sizeText(bytes) {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`
}

els.form.addEventListener('submit', async (e) => {
  e.preventDefault()
  if (!picture || busy) return
  busy = true
  els.generate.disabled = true
  showError('')
  const o = options()
  try {
    setStatus('Animating your photo…', 0)
    // the text's fonts must be loaded before they are drawn into the frames
    await textEditor.fontsReady()
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r))) // let the status show first
    const job = renderFrames(o)
    const bytes = await encode(job)
    if (gifUrl) URL.revokeObjectURL(gifUrl)
    const name = `funbot-${pictureName}-${o.style}.gif`
    const words = o.texts.map((t) => t.text.trim()).filter(Boolean)
    gifFile = new File([bytes], name, { type: 'image/gif' })
    gifUrl = URL.createObjectURL(gifFile)
    els.gif.src = gifUrl
    els.gif.alt = `Your photo, animated: ${STYLES[o.style].label.toLowerCase()}${words.length ? `, with the text ${words.map((w) => `“${w}”`).join(', ')}` : ''}`
    const seconds = ((FRAMES * o.delay) / 1000).toFixed(1)
    els.meta.textContent = `${job.width} × ${job.height} · ${sizeText(bytes.length)} · a ${seconds}-second loop, forever`
    els.download.href = gifUrl
    els.download.download = name
    els.share.hidden = !(navigator.canShare && navigator.canShare({ files: [gifFile] }))
    els.result.hidden = false
    setStatus('Your GIF is ready.')
    els.result.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'nearest' })
  } catch (error) {
    console.error(error)
    setStatus('')
    showError('Something went wrong making that GIF. Try a smaller size or another photo.')
  } finally {
    busy = false
    els.generate.disabled = !picture
  }
})

els.share.addEventListener('click', async () => {
  try {
    await navigator.share({ files: [gifFile], title: 'Made with Fun Bot' })
  } catch {
    /* closed the share sheet */
  }
})

els.again.addEventListener('click', () => {
  els.styles.querySelector('input:checked')?.focus()
  els.styles.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'center' })
})

syncControls()
