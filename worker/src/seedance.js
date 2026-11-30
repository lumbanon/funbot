// Seedance image-to-video through BytePlus ModelArk's content-generation tasks API, and a free mock.
//
//   Create:  POST {base}/contents/generations/tasks
//            {"model", "content": [text, image_url (role first_frame)], "resolution", "duration", "ratio", ...}
//            (Seedance 2.0 takes these as fields; the old "--duration 5" flags in the text are ignored)
//   Status:  GET  {base}/contents/generations/tasks/{id}
//            -> status queued | running | succeeded | failed | cancelled | expired,
//               and content.video_url (a time-limited link to an MP4) once it succeeded.
// The picture is sent inline as a data: URL, so it is never published anywhere.
// (The same calls as the Kalunox platform's agents/morrow_agents/funbot.py.)

import MOCK_VIDEO from './mock.mp4'

export const STYLES = {
  wave: 'The main subject waves hello in a friendly, natural way.',
  dance: 'The main subject dances happily to an upbeat rhythm.',
  scuba: 'The main subject does the Scuba dance meme: pinches their nose shut with one hand (or paw) as if going underwater, raises the other arm straight up overhead and wiggles that hand from side to side, and slowly sinks down in the frame as if going under water, then bobs back up. If the hands or paws are out of the picture, bring them into view.',
  sixseven: 'The main subject does the 6 7 dance: raises both hands (or paws, for an animal) palms up and moves them up and down in turn as if weighing something, with a playful shrug. If the hands or paws are out of the picture, bring them into view.',
  slickback: 'The main subject does the Slickback dance: glides smoothly side to side, legs moving lightly as if floating just above the floor.',
  griddy: 'The main subject does the Griddy dance: quick alternating heel taps while swinging the arms (or front legs), rocking side to side.',
  laugh: 'The main subject bursts into warm, joyful laughter.',
  jump: 'The main subject jumps up with excitement and lands softly.',
  alive: 'Subtle lifelike motion: breathing, blinking, hair and clothes moving in a light breeze.',
  cinematic: 'A slow cinematic camera push-in with gentle parallax and depth.',
  cute: 'A cute, bouncy, playful animation with a happy expression.',
  custom: '',
}
const KEEP_LOOK = "Keep the original picture's style, colours and composition. Smooth motion that loops well."

export function providerPrompt(style, prompt) {
  return [STYLES[style], prompt, KEEP_LOOK].filter(Boolean).join(' ')
}

/** Seedance's error codes, in words a visitor can act on. */
function friendly(code, message) {
  const c = String(code || '').toLowerCase()
  if (c.includes('sensitive') || c.includes('risk') || c.includes('moderation'))
    return 'The AI declined this picture or description. Try a different photo or wording.'
  if (c.includes('ratelimit') || c.includes('quota') || c.includes('limit')) return 'The AI is busy right now. Try again in a little while.'
  if (c.includes('image') || c.includes('invalid')) return 'The AI couldn’t use this picture. Try a clearer photo, at least 300 pixels on each side.'
  return message ? 'The AI couldn’t make this animation. Try another photo.' : 'Something went wrong on the AI’s side.'
}

export class ProviderError extends Error {
  constructor(message, { status = 502, refund = true } = {}) {
    super(message)
    this.status = status
    this.refund = refund
  }
}

export class Seedance {
  name = 'seedance'

  constructor(env) {
    this.base = (env.SEEDANCE_BASE_URL || '').replace(/\/+$/, '')
    this.model = env.SEEDANCE_MODEL
    this.key = env.SEEDANCE_API_KEY
  }

  async call(method, path, body) {
    let res
    try {
      res = await fetch(`${this.base}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.key}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
    } catch {
      throw new ProviderError('The AI service can’t be reached right now. Try again soon.')
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const err = data.error || {}
      console.log('seedance refused', res.status, err.code, err.message) // never the key or the picture
      throw new ProviderError(friendly(err.code, err.message), { status: res.status === 429 ? 503 : 502 })
    }
    return data
  }

  async submit({ image, style, prompt, duration, resolution }) {
    const job = await this.call('POST', '/contents/generations/tasks', {
      model: this.model,
      content: [
        { type: 'text', text: providerPrompt(style, prompt) },
        { type: 'image_url', image_url: { url: image }, role: 'first_frame' },
      ],
      resolution,
      duration,
      ratio: 'adaptive', // the photo's own shape
      generate_audio: false, // a GIF has no sound: don't pay for it
      watermark: false,
    })
    if (!job.id) throw new ProviderError('The AI didn’t accept the request. Try again soon.')
    return String(job.id)
  }

  /** { status: 'running' | 'succeeded' | 'failed', videoUrl?, error? } */
  async poll(id) {
    const task = await this.call('GET', `/contents/generations/tasks/${encodeURIComponent(id)}`)
    if (task.status === 'succeeded') {
      const url = task.content?.video_url
      return url ? { status: 'succeeded', videoUrl: url } : { status: 'failed', error: 'No video came back. Try again.' }
    }
    if (['failed', 'cancelled', 'expired'].includes(task.status)) {
      const err = task.error || {}
      console.log('seedance task failed', task.status, err.code, err.message)
      return { status: 'failed', error: friendly(err.code, err.message || task.status) }
    }
    return { status: 'running' }
  }

  async video(url) {
    if (!/^https:\/\//.test(url || '')) throw new ProviderError('The video address isn’t secure.')
    const res = await fetch(url)
    if (!res.ok) throw new ProviderError('The finished video has expired. Make a new one tomorrow.', { status: 410, refund: false })
    return res
  }
}

/** A stand-in that costs nothing: "finishes" after a few seconds with a sample video. */
export class Mock {
  name = 'mock'

  constructor(env) {
    this.seconds = Number(env.MOCK_SECONDS ?? 6)
  }

  async submit() {
    return `mock-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`
  }

  async poll(id) {
    const started = Number(id.split('-')[1])
    return Date.now() - started >= this.seconds * 1000 ? { status: 'succeeded', videoUrl: 'mock' } : { status: 'running' }
  }

  async video() {
    return new Response(MOCK_VIDEO, { headers: { 'Content-Type': 'video/mp4' } })
  }
}
