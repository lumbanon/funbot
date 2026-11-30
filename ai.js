// Fun Bot's AI animations, through the Fun Bot Worker (worker/): this page never holds the Seedance key.
// The Worker returns a short MP4; this page reads its frames and makes the GIF itself, like the motion
// effects.

// The Worker's address (public - it is not a secret). Empty: the AI option isn't shown.
// Testing on localhost: add ?ai=http://127.0.0.1:8787 to the page's address to use `npx wrangler dev`.
const WORKER_URL = 'https://funbot-ai.lumbanon00.workers.dev'
const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
export const AI_URL = (local && new URLSearchParams(location.search).get('ai')) || WORKER_URL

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
