// Fun Bot's AI animations, through the Fun Bot Worker (worker/): this page never holds the Seedance key.
// The Worker returns a short MP4; this page reads its frames and makes the GIF itself, like the motion
// effects.

// The Worker's address (public - it is not a secret). Empty: the AI option isn't shown.
// Testing on localhost: add ?ai=http://127.0.0.1:8787 to the page's address to use `npx wrangler dev`.
const WORKER_URL = 'https://funbot-ai.lumbanon00.workers.dev'
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
export const AI_URL = (local && new URLSearchParams(location.search).get('ai')) || WORKER_URL

/**
 * What the AI can do: TikTok dance presets (choreography-inspired, not exact copies). Each is written out
 * in full for Seedance in the Worker (STYLES in worker/src/seedance.js, with the same ids).
 */
export const AI_STYLES = {
  deckhalls: { emoji: '🎄', label: "Deck the Halls", hint: "Side steps, claps and a joyful hands-up", trend: true },
  babydoll: { emoji: '🎀', label: "Babydoll Two Step", hint: "Two steps each way, with shoulder shimmies", trend: true },
  zany: { emoji: '🤪', label: "Zany Emote", hint: "Goofy arm swings and big knee lifts", trend: true },
  damehombro: { emoji: '💃', label: "Dame Hombro", hint: "Shoulders bouncing left, right, left", trend: true },
  bowbow: { emoji: '🥊', label: "Bow Bow Bow", hint: "Arm punches and shoulder pops, on three beats", trend: true },
  canride: { emoji: '🎧', label: "Can I Ride", hint: "Hip sways, arm pumps and little side steps", trend: true },
  kidman: { emoji: '💅', label: "Nicole Kidman", hint: "Sharp arms, hip accents and head turns", trend: true },
  bicepheart: { emoji: '💪', label: "Bicep Heart", hint: "Flexes one arm and makes a heart over it", trend: true },
  budots: { emoji: '🥁', label: "Hawak Mo Ang Beat", hint: "Budots: arm up, hand behind the head, wrist flicks", trend: true },
  sixseven: { emoji: '🤷', label: "67 (Six Seven)", hint: "Palms up, see-sawing: six… seven!", trend: true },
  scuba: { emoji: '🤿', label: "Scuba Dance", hint: "Pinches the nose and swims to the beat", trend: true },
  custom: { emoji: '✍️', label: 'Describe your own', hint: 'Tell the AI exactly how it should move' },
}

const MAX_SIDE = 1280 // the photo is sent at most this big
const POLL_MS = 2500

async function call(path, init) {
  let res
  try {
    res = await fetch(`${AI_URL.replace(/\/+$/, '')}${path}`, init)
  } catch {
    throw new Error('The AI service can’t be reached right now. Check your connection and try again.')
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || 'Something went wrong. Try again soon.')
  }
  return res
}

/** { available, reason, message, remaining, perVisitor, mode, duration }, or null when it's unreachable. */
export async function aiStatus() {
  if (!AI_URL) return null
  try {
    return await (await call('/status')).json()
  } catch {
    return null
  }
}

/** The photo as a JPEG data URL, no bigger than MAX_SIDE. */
function photoData(picture) {
  const k = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(picture.width * k)
  canvas.height = Math.round(picture.height * k)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff' // a see-through PNG gets a white background, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.9)
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/** Ask the AI to animate the photo; resolves to the finished MP4 as a Blob. onProgress gets 0 to 1. */
export async function aiAnimate(picture, { style, prompt }, onProgress) {
  const res = await call('/animations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: photoData(picture), style, prompt }),
  })
  const { id } = await res.json()
  for (;;) {
    await wait(POLL_MS)
    const state = await (await call(`/animations/${encodeURIComponent(id)}`)).json()
    onProgress?.(state.progress ?? 0)
    if (state.status === 'failed') throw new Error(state.error || 'The AI couldn’t make this animation. Try another photo.')
    if (state.status === 'succeeded') break
  }
  return (await call(`/animations/${encodeURIComponent(id)}/video`)).blob()
}

/** Open a video Blob, ready to seek: { video, duration, close() }. */
export async function openVideo(blob) {
  const url = URL.createObjectURL(blob)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url
  try {
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve
      video.onerror = () => reject(new Error('This browser couldn’t play the AI’s video.'))
    })
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
  return { video, duration: video.duration, close: () => URL.revokeObjectURL(url) }
}

/** Show frame `time` (seconds) of the video. */
export function seek(video, time) {
  return new Promise((resolve) => {
    video.onseeked = () => resolve()
    video.currentTime = time
  })
}
