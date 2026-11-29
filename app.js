// Fun Bot: a photo in, a looping GIF out - entirely in this browser. Nothing is uploaded anywhere.
import { STYLES, drawFrame, frameSize } from './animate.js'

const FRAMES = 24
const DELAY_MS = 80 // about 12 frames a second: a 2-second loop
const MAX_FILE_MB = 20

const $ = (selector) => document.querySelector(selector)
const els = {
  form: $('#maker'),
  file: $('#photo'),
  drop: $('#drop'),
  dropText: $('#drop-text'),
  preview: $('#preview'),
  styles: $('#styles'),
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

let picture = null // the decoded photo
let pictureName = 'photo'
let gifUrl = null
let gifFile = null
let busy = false

// -- the style choices ---------------------------------------------------------------------------

els.styles.innerHTML = Object.entries(STYLES)
  .map(
    ([id, s], i) => `
    <label class="chip">
      <input type="radio" name="style" value="${id}" ${i === 0 ? 'checked' : ''} />
      <span class="chip-label">${s.label}</span>
      <span class="chip-hint">${s.hint}</span>
    </label>`,
  )
  .join('')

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
  try {
    picture = await decode(file)
  } catch {
    picture = null
    return showError('This browser couldn’t open that picture. Try a JPG or PNG.')
  }
  if (picture.width < 64 || picture.height < 64) {
    picture = null
    return showError('That picture is very small. Choose one at least 64 pixels on each side.')
  }
  pictureName = file.name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').slice(0, 40) || 'photo'
  const url = URL.createObjectURL(file)
  els.preview.onload = () => URL.revokeObjectURL(url)
  els.preview.src = url
  els.preview.hidden = false
  els.drop.classList.add('has-photo')
  els.dropText.textContent = 'Tap to choose another photo'
  els.generate.disabled = false
  setStatus('Pick a style, then make your GIF.')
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

function renderFrames(style, longest) {
  const [w, h] = frameSize(picture, longest)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingQuality = 'high'
  const frames = []
  for (let i = 0; i < FRAMES; i++) {
    drawFrame(ctx, picture, style, i / FRAMES, w, h)
    frames.push(ctx.getImageData(0, 0, w, h).data.buffer)
  }
  return { frames, width: w, height: h, delay: DELAY_MS }
}

/** Encode in a background thread; if this browser can't run one, encode here instead. */
function encode(job) {
  return new Promise((resolve, reject) => {
    let worker
    try {
      worker = new Worker(new URL('./encoder.js', import.meta.url), { type: 'module' })
    } catch {
      return import('./encoder.js').then(({ encode }) => resolve(encode(job, (p) => setStatus('Making your GIF…', p))), reject)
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
      worker.terminate()
      e.preventDefault()
      import('./encoder.js').then(({ encode }) => resolve(encode(job, (p) => setStatus('Making your GIF…', p))), reject)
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
  const style = new FormData(els.form).get('style')
  const longest = Number(new FormData(els.form).get('size'))
  try {
    setStatus('Animating your photo…', 0)
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r))) // let the status show first
    const job = renderFrames(style, longest)
    const bytes = await encode(job)
    if (gifUrl) URL.revokeObjectURL(gifUrl)
    const name = `funbot-${pictureName}-${style}.gif`
    gifFile = new File([bytes], name, { type: 'image/gif' })
    gifUrl = URL.createObjectURL(gifFile)
    els.gif.src = gifUrl
    els.gif.alt = `Your photo, animated: ${STYLES[style].label.toLowerCase()}`
    els.meta.textContent = `${job.width} × ${job.height} · ${sizeText(bytes.length)} · loops forever`
    els.download.href = gifUrl
    els.download.download = name
    els.share.hidden = !(navigator.canShare && navigator.canShare({ files: [gifFile] }))
    els.result.hidden = false
    setStatus('Your GIF is ready.')
    els.result.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' })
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
  els.styles.scrollIntoView({ behavior: 'smooth', block: 'center' })
})
