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

// The TikTok dance presets on the page's AI list (AI_STYLES in ai.js, the same ids): choreography-inspired
// prompts, 5 seconds each, made to loop. KEEP_LOOK goes after every one, and after a visitor's own words.
export const STYLES = {
  deckhalls: "Animate the subject performing a cheerful Christmas dance. Alternate side steps with gentle knee bounces, rhythmic arm swings, two quick claps and playful shoulder movements. Briefly raise both hands with a joyful expression, then lower them. Fit one compact, rhythmic movement cycle into five seconds, without relying on music. Start moving immediately and smoothly return to the exact starting pose and motion phase at the loop boundary. No cuts, freeze frames, zoom or camera movement.",
  babydoll: "Perform a bouncy two-step dance, stepping twice to the right and twice to the left while gently bending the knees. Add circular arm movements, alternating shoulder shimmies and a cheerful smile. Repeat the sequence with smooth weight transfers. Fit one compact, rhythmic movement cycle into five seconds, without relying on music. Start moving immediately and smoothly return to the exact starting pose and motion phase at the loop boundary. No cuts, freeze frames, zoom or camera movement.",
  zany: "Perform a goofy Fortnite-inspired Zany dance. Swing bent arms rapidly from side to side, alternate exaggerated knee lifts, bounce on the feet and twist the upper body rhythmically. Use a comedic expression and energetic but physically believable movements. Fit one compact, rhythmic movement cycle into five seconds, without relying on music. Start moving immediately and smoothly return to the exact starting pose and motion phase at the loop boundary. No cuts, freeze frames, zoom or camera movement.",
  damehombro: "Rhythmically bounce the left and right shoulders in alternating movements, keeping the elbows loosely bent. Add subtle torso rotations, gentle head nods and a playful smile. Maintain an even rhythm. Fit one compact, rhythmic movement cycle into five seconds, without relying on music. Start moving immediately and smoothly return to the exact starting pose and motion phase at the loop boundary. No cuts, freeze frames, zoom or camera movement.",
  bowbow: "Perform an energetic hip-hop dance with rhythmic knee bends, alternating foot taps, sharp sideways arm punches and coordinated shoulder pops. Emphasize three successive beats with quick upper-body movements. Maintain confident eye contact with the camera. Fit one compact, rhythmic movement cycle into five seconds, without relying on music. Start moving immediately and smoothly return to the exact starting pose and motion phase at the loop boundary. No cuts, freeze frames, zoom or camera movement.",
  canride: "Perform an upbeat electronic dance with alternating hip sways, controlled knee bounces, rhythmic arm pumps and small side steps. Maintain consistent tempo and smooth transitions. Finish by returning to the original stance. Fit one compact, rhythmic movement cycle into five seconds, without relying on music. Start moving immediately and smoothly return to the exact starting pose and motion phase at the loop boundary. No cuts, freeze frames, zoom or camera movement.",
  kidman: "Perform confident pop choreography with sharp arm extensions, controlled hip accents, dramatic shoulder movements, precise hand gestures and stylish head turns. Transition between movements fluidly and return to the starting pose. Fit one compact, rhythmic movement cycle into five seconds, without relying on music. Start moving immediately and smoothly return to the exact starting pose and motion phase at the loop boundary. No cuts, freeze frames, zoom or camera movement.",
  bicepheart: "Smile, raise one arm and flex the bicep. Curve the opposite hand over the flexed arm to create a heart shape. Briefly form the pose, tilt the head playfully, then smoothly return to the original position. Fit one compact, rhythmic movement cycle into five seconds, without relying on music. Start moving immediately and smoothly return to the exact starting pose and motion phase at the loop boundary. No cuts, freeze frames, zoom or camera movement.",
  budots: "Perform a playful Filipino Budots-inspired dance. Raise one bent arm above the shoulder while placing the other hand behind the head. Alternate small knee bounces, hip movements and rhythmic wrist flicks. Switch arm positions smoothly and maintain a cheerful expression. Fit one compact, rhythmic movement cycle into five seconds, without relying on music. Start moving immediately and smoothly return to the exact starting pose and motion phase at the loop boundary. No cuts, freeze frames, zoom or camera movement.",
  sixseven: "Perform the viral Six Seven meme hand gesture. Face the camera with both elbows bent and forearms extended forward, palms facing upward. Raise the right hand while lowering the left, then reverse the movement, repeatedly alternating the palms up and down like balancing two imaginary objects. Add subtle knee bounces and a playful facial expression. Keep the hands relaxed and clearly visible. Repeat the alternating gesture rhythmically and return to the initial pose. Fit one compact, rhythmic movement cycle into five seconds, without relying on music. Start moving immediately and smoothly return to the exact starting pose and motion phase at the loop boundary. No cuts, freeze frames, zoom or camera movement.",
  scuba: "Perform a playful scuba-diving-inspired dance while facing the camera. Pinch the nose gently with one hand as if preparing to dive, extend the opposite arm outward, and make rhythmic swimming-like arm sweeps while bouncing lightly at the knees. Alternate the arm positions and add a gentle side-to-side body sway. Maintain a playful expression and return to the starting pose. Keep the original setting and outfit; do not introduce water, diving equipment or underwater effects. Fit one compact, rhythmic movement cycle into five seconds, without relying on music. Start moving immediately and smoothly return to the exact starting pose and motion phase at the loop boundary. No cuts, freeze frames, zoom or camera movement.",
  custom: '',
}
const KEEP_LOOK =
  "Preserve the subject's original facial identity, body proportions, hairstyle, skin tone, clothing, background and lighting. Maintain realistic anatomy, natural joint articulation and smooth temporal consistency. Avoid extra limbs, malformed fingers, body reshaping, flickering and camera movement. Return smoothly to the starting pose for a seamless loop. Do not invent body parts outside the original framing."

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
