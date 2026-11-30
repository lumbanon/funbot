// How each style moves the picture. Every motion is a loop: t goes from 0 to 1 across the GIF and the
// last frame flows straight back into the first, so the GIF repeats without a jump.
//
// The picture is drawn larger than the frame (the overscan) so that moving, tilting or zooming it
// never shows an empty edge.

const TAU = Math.PI * 2

export const STYLES = {
  wave: { label: 'Make it wave', hint: 'A friendly side-to-side sway' },
  dance: { label: 'Make it dance', hint: 'Bounces and grooves to the beat' },
  laugh: { label: 'Make it laugh', hint: 'Shakes with the giggles' },
  jump: { label: 'Make it jump', hint: 'Hops up and lands with a squash' },
  alive: { label: 'Bring it to life', hint: 'Breathes gently, as if it’s alive' },
  cinematic: { label: 'Cinematic motion', hint: 'A slow film zoom with letterbox bars' },
  cute: { label: 'Cute animation', hint: 'A happy bounce with floating hearts' },
}

export const FILTERS = { none: 'Original', warm: 'Warm', mono: 'Black & white', vintage: 'Vintage', cool: 'Cool' }

export const SPEEDS = { slow: 130, normal: 80, fast: 50 } // milliseconds per frame

/** Where to draw the picture: offset (in frame widths/heights), rotation (radians), scale, pivot. */
function motion(style, t) {
  const s = Math.sin(TAU * t)
  const co = Math.cos(TAU * t)
  switch (style) {
    case 'wave':
      return { x: 0.02 * s, y: 0, rot: 0.07 * s, sx: 1, sy: 1, pivot: 'bottom' }
    case 'dance': {
      const bounce = Math.abs(Math.sin(TAU * t * 2))
      return { x: 0.035 * s, y: -0.035 * bounce, rot: 0.05 * Math.sin(TAU * t + Math.PI / 2), sx: 1, sy: 1 + 0.02 * bounce, pivot: 'bottom' }
    }
    case 'laugh': {
      const shake = Math.sin(TAU * t * 6)
      const chuckle = Math.abs(Math.sin(TAU * t * 3))
      return { x: 0.006 * shake, y: -0.012 * chuckle, rot: 0.025 * shake, sx: 1 + 0.015 * chuckle, sy: 1 - 0.02 * chuckle, pivot: 'bottom' }
    }
    case 'jump': {
      // up for the first 70% of the loop, then a quick squash on landing
      const air = t < 0.7 ? Math.sin((Math.PI * t) / 0.7) : 0
      const land = t >= 0.7 ? Math.sin((Math.PI * (t - 0.7)) / 0.3) : 0
      return { x: 0, y: -0.09 * air, rot: 0, sx: 1 + 0.06 * land - 0.02 * air, sy: 1 - 0.08 * land + 0.04 * air, pivot: 'bottom' }
    }
    case 'alive':
      return { x: 0.008 * Math.sin(TAU * t + 1), y: -0.006 * s, rot: 0.008 * co, sx: 1 + (0.025 * (1 - co)) / 2, sy: 1 + (0.035 * (1 - co)) / 2, pivot: 'bottom' }
    case 'cinematic':
      return { x: 0.03 * s, y: 0.012 * co, rot: 0, sx: 1 + (0.09 * (1 - co)) / 2, sy: 1 + (0.09 * (1 - co)) / 2, pivot: 'center' }
    case 'cute': {
      const hop = Math.abs(Math.sin(TAU * t * 2))
      return { x: 0, y: -0.03 * hop, rot: 0.03 * s, sx: 1 + 0.02 * hop, sy: 1 - 0.01 * hop, pivot: 'bottom' }
    }
    default:
      return { x: 0, y: 0, rot: 0, sx: 1, sy: 1, pivot: 'center' }
  }
}

/**
 * How much larger than the frame to draw the picture so no edge ever shows. It's worked out from the
 * motion itself: every frame corner, at every moment of the loop, must land on the picture.
 */
function overscan(style, img, w, h) {
  const base = Math.max(w / img.width, h / img.height) // the size that just covers the frame
  let need = 1
  for (let i = 0; i < 64; i++) {
    const m = motion(style, i / 64)
    const tx = w / 2 + m.x * w
    const ty = (m.pivot === 'bottom' ? h : h / 2) + m.y * h
    const cos = Math.cos(m.rot)
    const sin = Math.sin(m.rot)
    for (const [px, py] of [[0, 0], [w, 0], [0, h], [w, h]]) {
      // the corner in the picture's own coordinates (undo the move, the tilt and the stretch)
      const dx = px - tx
      const dy = py - ty
      const u = (dx * cos + dy * sin) / m.sx
      const v = (-dx * sin + dy * cos) / m.sy
      need = Math.max(need, (2 * Math.abs(u)) / (img.width * base))
      // see drawFrame: a "bottom" picture spans -(ih + h) / 2 to (ih - h) / 2, a "center" one ±ih / 2
      const reach = m.pivot === 'bottom' ? Math.abs(2 * v + h) : 2 * Math.abs(v)
      need = Math.max(need, reach / (img.height * base))
    }
  }
  return need * 1.02 // a hair extra, for the soft edge pixels
}

function heart(ctx, x, y, size, color, alpha) {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.translate(x, y)
  ctx.scale(size / 20, size / 20)
  ctx.beginPath()
  ctx.moveTo(0, 6)
  ctx.bezierCurveTo(-10, -2, -10, -12, 0, -6)
  ctx.bezierCurveTo(10, -12, 10, -2, 0, 6)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

// floating hearts: where each starts across the frame, its size, and its place in the loop
const HEARTS = [
  [0.12, 22, 0.0],
  [0.3, 16, 0.55],
  [0.52, 26, 0.25],
  [0.72, 18, 0.75],
  [0.88, 21, 0.4],
]

function hearts(ctx, t, w, h) {
  ctx.save()
  ctx.fillStyle = 'rgba(242, 161, 138, 0.12)'
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
  const unit = Math.min(w, h) / 320
  for (const [x0, size, offset] of HEARTS) {
    const p = (t + offset) % 1 // 0 at the bottom, 1 at the top
    const x = (x0 + 0.03 * Math.sin(TAU * (p * 1.5 + offset))) * w
    heart(ctx, x, h * (1.05 - 1.15 * p), size * unit, '#e8607a', Math.sin(Math.PI * p) * 0.9)
  }
}

function letterbox(ctx, w, h) {
  const bar = Math.round(h * 0.1)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w, bar)
  ctx.fillRect(0, h - bar, w, bar)
}

/** Colour filters, made with blend modes (they work in every browser, unlike canvas filters). */
function filter(ctx, name, w, h) {
  if (!name || name === 'none') return
  ctx.save()
  if (name === 'mono' || name === 'vintage') {
    ctx.globalCompositeOperation = 'saturation'
    ctx.fillStyle = `rgba(128, 128, 128, ${name === 'mono' ? 1 : 0.55})`
    ctx.fillRect(0, 0, w, h)
  }
  if (name === 'vintage') {
    ctx.globalCompositeOperation = 'soft-light'
    ctx.fillStyle = 'rgba(196, 150, 92, 0.6)'
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'source-over'
    const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72)
    v.addColorStop(0, 'rgba(40, 24, 10, 0)')
    v.addColorStop(1, 'rgba(40, 24, 10, 0.45)')
    ctx.fillStyle = v
    ctx.fillRect(0, 0, w, h)
  }
  if (name === 'warm') {
    ctx.globalCompositeOperation = 'soft-light'
    ctx.fillStyle = 'rgba(232, 170, 90, 0.55)'
    ctx.fillRect(0, 0, w, h)
  }
  if (name === 'cool') {
    ctx.globalCompositeOperation = 'soft-light'
    ctx.fillStyle = 'rgba(90, 150, 210, 0.5)'
    ctx.fillRect(0, 0, w, h)
  }
  ctx.restore()
}

// -- text: Canva-style boxes the visitor places anywhere ------------------------------------------

/** The fonts (all from Google Fonts, loaded by index.html). */
export const FONTS = {
  clean: { label: 'Clean', family: 'Geist', css: (px) => `700 ${px}px Geist, system-ui, sans-serif` },
  meme: { label: 'Bold', family: 'Anton', css: (px) => `400 ${px}px Anton, Impact, sans-serif` },
  rounded: { label: 'Rounded', family: 'Fredoka', css: (px) => `600 ${px}px Fredoka, system-ui, sans-serif` },
  script: { label: 'Script', family: 'Pacifico', css: (px) => `400 ${px}px Pacifico, cursive` },
  marker: { label: 'Marker', family: 'Permanent Marker', css: (px) => `400 ${px}px 'Permanent Marker', cursive` },
  elegant: { label: 'Elegant', family: 'Playfair Display', css: (px) => `700 ${px}px 'Playfair Display', Georgia, serif` },
}

export const TEXT_COLORS = {
  '#ffffff': 'White',
  '#111413': 'Black',
  '#ffe27a': 'Yellow',
  '#ff7eb6': 'Pink',
  '#ff5a4e': 'Red',
  '#6cc4ff': 'Blue',
  '#7be08a': 'Green',
  rainbow: 'Rainbow',
}

export const TEXT_STYLES = { outline: 'Outline', shadow: 'Shadow', box: 'Highlight', plain: 'Plain' }

export const TEXT_ANIMS = { none: 'Still', pop: 'Pop', wiggle: 'Wiggle', bounce: 'Bounce', type: 'Type in' }

/** A new text box: x and y are its centre (0 to 1 across the frame), size is a share of the shorter side. */
export function newText(fields = {}) {
  return { text: 'Your text', x: 0.5, y: 0.5, size: 0.11, font: 'clean', color: '#ffffff', style: 'outline', anim: 'none', ...fields }
}

function isDark(color) {
  const m = /^#([0-9a-f]{6})$/i.exec(color)
  if (!m) return false
  const n = parseInt(m[1], 16)
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum < 0.45
}

/** Measure a text box (not moving): its size in frame pixels and how far it reaches above and below its centre line. */
function measure(ctx, L, w, h) {
  const px = Math.max(8, Math.round(L.size * Math.min(w, h)))
  ctx.font = (FONTS[L.font] ?? FONTS.clean).css(px)
  const text = L.text.trim() ? L.text : 'Text'
  const m = ctx.measureText(text)
  const up = m.actualBoundingBoxAscent || px * 0.6
  const down = m.actualBoundingBoxDescent || px * 0.3
  const padX = L.style === 'box' ? px * 0.35 : px * 0.12
  const padY = L.style === 'box' ? px * 0.2 : px * 0.12
  return { px, width: m.width, up, down, padX, padY }
}

/** Where a text box sits, in frame pixels - for the drag handles drawn over the preview. */
export function textBounds(ctx, L, w, h) {
  ctx.save()
  const { width, up, down, padX, padY } = measure(ctx, L, w, h)
  ctx.restore()
  const cx = L.x * w
  const cy = L.y * h
  const mid = (down - up) / 2 // the ink's centre, relative to the line it's drawn on
  return { x: cx - width / 2 - padX, y: cy - (up + down) / 2 - padY, width: width + 2 * padX, height: up + down + 2 * padY, mid }
}

function drawText(ctx, L, t, w, h) {
  if (!L.text.trim()) return
  ctx.save()
  const { px, width, up, down, padX, padY } = measure(ctx, L, w, h)
  const beat = Math.sin(TAU * t * 2)
  ctx.translate(L.x * w, L.y * h)
  if (L.anim === 'bounce') ctx.translate(0, -px * 0.35 * Math.abs(beat))
  if (L.anim === 'wiggle') ctx.rotate(0.09 * beat)
  if (L.anim === 'pop') {
    const k = 1 + 0.16 * Math.max(0, beat) ** 2
    ctx.scale(k, k)
  }
  let text = L.text
  if (L.anim === 'type') {
    // letters appear one by one over most of the loop, then the whole line holds for a moment
    text = text.slice(0, Math.min(text.length, Math.floor((t / 0.72) * (text.length + 1))))
    if (!text) return ctx.restore()
  }
  const fill = L.color === 'rainbow' ? `hsl(${Math.round(360 * t)} 90% 64%)` : L.color
  const left = -width / 2 // always from the full line's left edge, so "Type in" grows rightwards in place
  const base = (up - down) / 2 // the line that centres the ink on the box's centre
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'

  if (L.style === 'box') {
    const bw = width + 2 * padX
    const bh = up + down + 2 * padY
    ctx.fillStyle = fill
    ctx.beginPath()
    if (ctx.roundRect) ctx.roundRect(-bw / 2, -bh / 2, bw, bh, Math.min(bh / 2, px * 0.3))
    else ctx.rect(-bw / 2, -bh / 2, bw, bh)
    ctx.fill()
    ctx.fillStyle = L.color !== 'rainbow' && isDark(L.color) ? '#ffffff' : '#111413'
    ctx.fillText(text, left, base)
  } else {
    if (L.style === 'outline') {
      ctx.lineWidth = Math.max(2, px * 0.15)
      ctx.strokeStyle = isDark(fill) ? 'rgba(255, 255, 255, 0.95)' : 'rgba(17, 20, 19, 0.92)'
      ctx.strokeText(text, left, base)
    }
    if (L.style === 'shadow') {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'
      ctx.shadowBlur = px * 0.18
      ctx.shadowOffsetY = px * 0.06
    }
    ctx.fillStyle = fill
    ctx.fillText(text, left, base)
  }
  ctx.restore()
}

/**
 * Draw frame `t` (0 to 1) into a w×h canvas context.
 * opts: { style, filter, texts (newText()'s shape) }
 */
export function drawFrame(ctx, img, t, w, h, opts) {
  const { style } = opts
  const m = motion(style, t)
  const k = Math.max(w / img.width, h / img.height) * overscan(style, img, w, h)
  const iw = img.width * k
  const ih = img.height * k

  ctx.save()
  ctx.fillStyle = '#1b201e'
  ctx.fillRect(0, 0, w, h)
  ctx.translate(w / 2 + m.x * w, (m.pivot === 'bottom' ? h : h / 2) + m.y * h)
  ctx.rotate(m.rot)
  ctx.scale(m.sx, m.sy)
  // for "bottom", the picture's own bottom sits a little below the frame so it never shows
  ctx.drawImage(img, -iw / 2, m.pivot === 'bottom' ? -ih + (ih - h) / 2 : -ih / 2, iw, ih)
  ctx.restore()

  filter(ctx, opts.filter, w, h)

  if (style === 'cinematic') {
    // warm grade, a soft vignette and letterbox bars
    if (!opts.filter || opts.filter === 'none') filter(ctx, 'warm', w, h)
    const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75)
    v.addColorStop(0, 'rgba(0,0,0,0)')
    v.addColorStop(1, 'rgba(0,0,0,0.45)')
    ctx.fillStyle = v
    ctx.fillRect(0, 0, w, h)
  }
  if (style === 'cute') hearts(ctx, t, w, h)
  if (style === 'cinematic') letterbox(ctx, w, h)

  for (const L of opts.texts || []) drawText(ctx, L, t, w, h)
}

/**
 * Draw one frame of an AI animation (a video frame, or the photo itself while waiting) into a w×h canvas
 * context: the picture covers the frame and keeps still - the AI made the motion - then the colour filter
 * and the text go on top, as in drawFrame().
 */
export function drawStillFrame(ctx, img, t, w, h, opts) {
  const iw = img.videoWidth || img.width
  const ih = img.videoHeight || img.height
  const k = Math.max(w / iw, h / ih)
  ctx.save()
  ctx.fillStyle = '#1b201e'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k)
  ctx.restore()
  filter(ctx, opts.filter, w, h)
  for (const L of opts.texts || []) drawText(ctx, L, t, w, h)
}

/** The GIF's size for a picture: the longer side is `longest`, both sides even. */
export function frameSize(img, longest) {
  const k = Math.min(1, longest / Math.max(img.width, img.height))
  const even = (n) => Math.max(2, Math.round((n * k) / 2) * 2)
  return [even(img.width), even(img.height)]
}
