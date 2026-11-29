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
  custom: { label: 'Custom', hint: 'Mix your own moves and effects' },
}

/** The Custom style's settings: each move is 0 (off) to 1 (the most). */
export const CUSTOM_DEFAULTS = { sway: 0.5, bounce: 0.3, zoom: 0, tilt: 0.3, shake: 0, effect: 'none', letterbox: false }

export const FILTERS = { none: 'Original', warm: 'Warm', mono: 'Black & white', vintage: 'Vintage', cool: 'Cool' }

export const SPEEDS = { slow: 130, normal: 80, fast: 50 } // milliseconds per frame

/** Where to draw the picture: offset (in frame widths/heights), rotation (radians), scale, pivot. */
function motion(style, t, c) {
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
    case 'custom': {
      const hop = Math.abs(Math.sin(TAU * t * 2))
      const jitter = Math.sin(TAU * t * 6)
      const zoom = (0.18 * c.zoom * (1 - co)) / 2
      return {
        x: 0.045 * c.sway * s + 0.008 * c.shake * jitter,
        y: -0.09 * c.bounce * hop,
        rot: 0.14 * c.tilt * Math.sin(TAU * t + Math.PI / 2) + 0.03 * c.shake * jitter,
        sx: 1 + zoom + 0.02 * c.bounce * hop,
        sy: 1 + zoom - 0.015 * c.bounce * hop,
        pivot: c.zoom > c.bounce ? 'center' : 'bottom',
      }
    }
    default:
      return { x: 0, y: 0, rot: 0, sx: 1, sy: 1, pivot: 'center' }
  }
}

/** How much larger than the frame to draw the picture so no edge ever shows. */
function overscan(style, c) {
  if (style !== 'custom') return 1.14
  return 1.08 + 0.1 * c.sway + 0.1 * c.bounce + 0.3 * c.tilt + 0.05 * c.shake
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

function sparkle(ctx, x, y, size, alpha) {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = '#fff6d8'
  ctx.shadowColor = 'rgba(232, 199, 119, 0.9)'
  ctx.shadowBlur = size * 0.8
  ctx.translate(x, y)
  ctx.beginPath()
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    ctx.lineTo(Math.cos(a) * size, Math.sin(a) * size)
    ctx.lineTo(Math.cos(a + Math.PI / 4) * size * 0.22, Math.sin(a + Math.PI / 4) * size * 0.22)
  }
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
// sparkles: position, size, and when in the loop each one shines brightest
const SPARKLES = [
  [0.14, 0.2, 12, 0.0],
  [0.82, 0.16, 15, 0.3],
  [0.7, 0.62, 10, 0.55],
  [0.24, 0.72, 13, 0.8],
  [0.5, 0.1, 9, 0.15],
  [0.9, 0.86, 11, 0.65],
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

function sparkles(ctx, t, w, h) {
  const unit = Math.min(w, h) / 320
  for (const [x, y, size, offset] of SPARKLES) {
    const glow = Math.max(0, Math.sin(TAU * (t + offset)))
    if (glow > 0.02) sparkle(ctx, x * w, y * h, size * unit * (0.5 + glow * 0.7), glow)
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

/** A caption across the top or bottom: bold white text with a dark outline, shrunk to fit. */
function caption(ctx, text, position, w, h) {
  text = (text || '').trim()
  if (!text) return
  let size = Math.round(Math.min(w, h) * 0.11)
  const font = (px) => `700 ${px}px Geist, system-ui, -apple-system, 'Segoe UI', sans-serif`
  ctx.save()
  ctx.font = font(size)
  while (size > 10 && ctx.measureText(text).width > w * 0.9) {
    size -= 1
    ctx.font = font(size)
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = position === 'top' ? 'top' : 'bottom'
  const y = position === 'top' ? h * 0.05 : h * 0.95
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(2, size * 0.16)
  ctx.strokeStyle = 'rgba(17, 20, 19, 0.92)'
  ctx.strokeText(text, w / 2, y)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(text, w / 2, y)
  ctx.restore()
}

/**
 * Draw frame `t` (0 to 1) into a w×h canvas context.
 * opts: { style, custom (CUSTOM_DEFAULTS' shape), filter, caption, captionAt ('top' | 'bottom') }
 */
export function drawFrame(ctx, img, t, w, h, opts) {
  const { style } = opts
  const c = { ...CUSTOM_DEFAULTS, ...opts.custom }
  const m = motion(style, t, c)
  const k = Math.max(w / img.width, h / img.height) * overscan(style, c)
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
  if (style === 'cute' || (style === 'custom' && c.effect === 'hearts')) hearts(ctx, t, w, h)
  if (style === 'custom' && c.effect === 'sparkles') sparkles(ctx, t, w, h)
  if (style === 'cinematic' || (style === 'custom' && c.letterbox)) letterbox(ctx, w, h)

  caption(ctx, opts.caption, opts.captionAt, w, h)
}

/** The GIF's size for a picture: the longer side is `longest`, both sides even. */
export function frameSize(img, longest) {
  const k = Math.min(1, longest / Math.max(img.width, img.height))
  const even = (n) => Math.max(2, Math.round((n * k) / 2) * 2)
  return [even(img.width), even(img.height)]
}
