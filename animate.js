// How each style moves the picture. Every motion is a loop: t goes from 0 to 1 across the GIF and the
// last frame flows straight back into the first, so the GIF repeats without a jump.
//
// The picture is drawn slightly larger than the frame (OVERSCAN) so that moving, tilting or zooming it
// never shows an empty edge.

const TAU = Math.PI * 2
const OVERSCAN = 1.14

export const STYLES = {
  wave: { label: 'Make it wave', hint: 'A friendly side-to-side sway' },
  dance: { label: 'Make it dance', hint: 'Bounces and grooves to the beat' },
  laugh: { label: 'Make it laugh', hint: 'Shakes with the giggles' },
  jump: { label: 'Make it jump', hint: 'Hops up and lands with a squash' },
  alive: { label: 'Bring it to life', hint: 'Breathes gently, as if it’s alive' },
  cinematic: { label: 'Cinematic motion', hint: 'A slow film zoom with letterbox bars' },
  cute: { label: 'Cute animation', hint: 'A happy bounce with floating hearts' },
}

/** Where to draw the picture: its offset (in frame widths/heights), rotation (radians) and scale. */
function motion(style, t) {
  const s = Math.sin(TAU * t)
  const c = Math.cos(TAU * t)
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
      return { x: 0.008 * Math.sin(TAU * t + 1), y: -0.006 * s, rot: 0.008 * c, sx: 1 + 0.025 * (1 - c) / 2, sy: 1 + 0.035 * (1 - c) / 2, pivot: 'bottom' }
    case 'cinematic':
      return { x: 0.03 * s, y: 0.012 * c, rot: 0, sx: 1 + 0.09 * (1 - c) / 2, sy: 1 + 0.09 * (1 - c) / 2, pivot: 'center' }
    case 'cute': {
      const hop = Math.abs(Math.sin(TAU * t * 2))
      return { x: 0, y: -0.03 * hop, rot: 0.03 * s, sx: 1 + 0.02 * hop, sy: 1 - 0.01 * hop, pivot: 'bottom' }
    }
    default:
      return { x: 0, y: 0, rot: 0, sx: 1, sy: 1, pivot: 'center' }
  }
}

/** The picture's size inside a w×h frame: it covers the frame, plus the overscan. */
function cover(img, w, h) {
  const k = Math.max(w / img.width, h / img.height) * OVERSCAN
  return [img.width * k, img.height * k]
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

// the hearts in "cute": where each starts across the frame, how big it is, and its place in the loop
const HEARTS = [
  [0.12, 22, 0.0],
  [0.3, 16, 0.55],
  [0.52, 26, 0.25],
  [0.72, 18, 0.75],
  [0.88, 21, 0.4],
]

/** Draw frame `t` (0 to 1) of `style` into a w×h canvas context. */
export function drawFrame(ctx, img, style, t, w, h) {
  const m = motion(style, t)
  const [iw, ih] = cover(img, w, h)
  const px = w / 2
  const py = m.pivot === 'bottom' ? h : h / 2

  ctx.save()
  ctx.fillStyle = '#1b201e'
  ctx.fillRect(0, 0, w, h)
  ctx.translate(px + m.x * w, py + m.y * h)
  ctx.rotate(m.rot)
  ctx.scale(m.sx, m.sy)
  // centre the picture on the pivot (for "bottom", the picture's own bottom sits a little below the frame)
  const dy = m.pivot === 'bottom' ? -ih + (ih - h) / 2 : -ih / 2
  ctx.drawImage(img, -iw / 2, dy, iw, ih)
  ctx.restore()

  if (style === 'cinematic') {
    // warm grade, a soft vignette and letterbox bars
    ctx.save()
    ctx.globalCompositeOperation = 'soft-light'
    ctx.fillStyle = 'rgba(232, 199, 119, 0.35)'
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
    const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75)
    v.addColorStop(0, 'rgba(0,0,0,0)')
    v.addColorStop(1, 'rgba(0,0,0,0.45)')
    ctx.fillStyle = v
    ctx.fillRect(0, 0, w, h)
    const bar = Math.round(h * 0.1)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, bar)
    ctx.fillRect(0, h - bar, w, bar)
  }

  if (style === 'cute') {
    ctx.save()
    ctx.fillStyle = 'rgba(242, 161, 138, 0.12)'
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
    const unit = Math.min(w, h) / 320
    for (const [x0, size, offset] of HEARTS) {
      const p = (t + offset) % 1 // 0 at the bottom, 1 at the top
      const x = (x0 + 0.03 * Math.sin(TAU * (p * 1.5 + offset))) * w
      const y = h * (1.05 - 1.15 * p)
      const alpha = Math.sin(Math.PI * p) * 0.9
      heart(ctx, x, y, size * unit, '#e8607a', alpha)
    }
  }
}

/** The GIF's size for a picture: the longer side is `longest`, both sides even. */
export function frameSize(img, longest) {
  const k = Math.min(1, longest / Math.max(img.width, img.height))
  const even = (n) => Math.max(2, Math.round((n * k) / 2) * 2)
  return [even(img.width), even(img.height)]
}
