// Fun Bot's AI animations: a small Cloudflare Worker between the github.io page and Seedance.
//
// The page can't hold the Seedance key (anything a browser has, its visitor can read), so it sends the
// picture here. This Worker keeps the key as an encrypted secret, checks the limits, asks Seedance for a
// short video and hands the video back; the page turns it into a looping GIF itself.
//
// Limits, all checked before anything is spent (settings in wrangler.jsonc):
//   PER_VISITOR_DAILY   AI animations per visitor per day (a visitor = their IP address, hashed)
//   DAILY_TOTAL         AI animations per day for everyone together
//   MONTHLY_BUDGET_USD  spending stops for everyone once this month's estimated cost reaches it
//   Turnstile           Cloudflare's bot check, when TURNSTILE_SECRET is set
//
//   GET  /status                   how many AI animations this visitor has left today
//   POST /animations               { image: data URL, style, prompt?, turnstile? } -> { id }
//   GET  /animations/:id           { status: running | succeeded | failed, progress, error? }
//   GET  /animations/:id/video     the finished MP4 (only for the visitor who made it)

import { DurableObject } from 'cloudflare:workers'
import { Mock, ProviderError, STYLES, Seedance } from './seedance.js'

const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const MAX_BODY_BYTES = 4.5 * 1024 * 1024 // the image as base64, plus a little
const PROMPT_MAX = 200
const TYPICAL_SECONDS = 60 // for the progress bar: Seedance doesn't report a percentage
const GIVE_UP_MINUTES = 10
const BLOCKED_WORDS = [
  'nude', 'naked', 'nsfw', 'porn', 'sexual', 'sex', 'explicit', 'undress', 'lingerie', 'fetish',
  'gore', 'blood', 'kill', 'murder', 'suicide', 'self-harm', 'behead', 'torture', 'weapon', 'gun', 'bomb',
  'terror', 'nazi', 'child abuse', 'minor', 'deepfake',
]

// -- the ledger: counts and spending, in one place so two requests can't both slip under a limit ------

export class Ledger extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = ctx.storage.sql
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS uses (visitor TEXT, day TEXT, n INTEGER, PRIMARY KEY (visitor, day));
      CREATE TABLE IF NOT EXISTS totals (day TEXT PRIMARY KEY, n INTEGER);
      CREATE TABLE IF NOT EXISTS spend (month TEXT PRIMARY KEY, usd REAL);
      CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, visitor TEXT, created INTEGER, day TEXT, month TEXT,
                                        cost REAL, status TEXT, video_url TEXT, error TEXT);
    `)
  }

  one(query, ...args) {
    return this.sql.exec(query, ...args).toArray()[0]
  }

  usage({ visitor, day, month }) {
    return {
      mine: this.one('SELECT n FROM uses WHERE visitor = ? AND day = ?', visitor, day)?.n ?? 0,
      today: this.one('SELECT n FROM totals WHERE day = ?', day)?.n ?? 0,
      spent: this.one('SELECT usd FROM spend WHERE month = ?', month)?.usd ?? 0,
    }
  }

  /** Take one animation's worth of every limit, or say which limit stops it. */
  reserve({ visitor, day, month, cost, perVisitor, dailyTotal, budget }) {
    const u = this.usage({ visitor, day, month })
    if (u.mine >= perVisitor) return { ok: false, reason: 'visitor' }
    if (u.today >= dailyTotal) return { ok: false, reason: 'daily' }
    if (u.spent + cost > budget + 1e-9) return { ok: false, reason: 'budget' }
    this.sql.exec('INSERT INTO uses VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1', visitor, day)
    this.sql.exec('INSERT INTO totals VALUES (?, 1) ON CONFLICT DO UPDATE SET n = n + 1', day)
    this.sql.exec('INSERT INTO spend VALUES (?, ?) ON CONFLICT DO UPDATE SET usd = usd + excluded.usd', month, cost)
    // old rows are no use once their day is over
    this.sql.exec("DELETE FROM uses WHERE day < date('now', '-2 days')")
    this.sql.exec("DELETE FROM totals WHERE day < date('now', '-2 days')")
    this.sql.exec('DELETE FROM tasks WHERE created < ?', Date.now() - 3 * 86400_000)
    return { ok: true }
  }

  /** Give a reservation back: the visitor's turn always, the money only if nothing was charged. */
  release({ visitor, day, month, cost }) {
    this.sql.exec('UPDATE uses SET n = MAX(0, n - 1) WHERE visitor = ? AND day = ?', visitor, day)
    this.sql.exec('UPDATE totals SET n = MAX(0, n - 1) WHERE day = ?', day)
    if (cost) this.sql.exec('UPDATE spend SET usd = MAX(0, usd - ?) WHERE month = ?', cost, month)
  }

  addTask({ id, visitor, day, month, cost }) {
    this.sql.exec("INSERT INTO tasks VALUES (?, ?, ?, ?, ?, ?, 'running', NULL, NULL)", id, visitor, Date.now(), day, month, cost)
  }

  getTask(id) {
    return this.one('SELECT * FROM tasks WHERE id = ?', id) ?? null
  }

  /** Record how a task ended - once. A failure gives the visitor their turn (and the money) back. */
  finish({ id, status, videoUrl = null, error = null, refundCost = true }) {
    const t = this.getTask(id)
    if (!t || t.status !== 'running') return t
    this.sql.exec('UPDATE tasks SET status = ?, video_url = ?, error = ? WHERE id = ?', status, videoUrl, error, id)
    if (status === 'failed') this.release({ visitor: t.visitor, day: t.day, month: t.month, cost: refundCost ? t.cost : 0 })
    return this.getTask(id)
  }
}

// -- helpers ----------------------------------------------------------------------------------------

const today = () => new Date().toISOString().slice(0, 10)
const thisMonth = () => new Date().toISOString().slice(0, 7)
const tomorrow = () => new Date(Date.UTC(...today().split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0))) + 86400_000).toISOString()

function settings(env) {
  const mode = env.MODE === 'seedance' ? 'seedance' : 'mock'
  const duration = Number(env.DURATION_SECONDS || 5)
  const perSecond = Number(env.COST_PER_SECOND_USD || 0)
  return {
    mode,
    duration,
    resolution: env.RESOLUTION || '480p',
    cost: mode === 'seedance' ? duration * perSecond : 0,
    perVisitor: Number(env.PER_VISITOR_DAILY ?? 1),
    dailyTotal: Number(env.DAILY_TOTAL ?? 20),
    budget: Number(env.MONTHLY_BUDGET_USD ?? 5),
    // seedance mode only works when everything it needs is there - otherwise nothing is sent anywhere
    ready: mode === 'mock' || Boolean(env.SEEDANCE_API_KEY && env.SEEDANCE_MODEL && env.SEEDANCE_BASE_URL && perSecond > 0),
  }
}

function allowedOrigin(request, env) {
  const origin = request.headers.get('Origin') || ''
  const list = (env.ALLOWED_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean)
  if (list.includes(origin)) return origin
  if (env.ALLOW_LOCALHOST === 'true' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin
  return null
}

function reply(body, status, origin, extra = {}) {
  const headers = { 'Cache-Control': 'no-store', Vary: 'Origin', ...extra }
  if (origin) headers['Access-Control-Allow-Origin'] = origin
  if (body instanceof Response) {
    const res = new Response(body.body, body)
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v)
    return res
  }
  return Response.json(body, { status, headers })
}

async function visitorId(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  const data = new TextEncoder().encode(`${env.VISITOR_SALT || 'funbot'}:${ip}`)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** The picture's real type, from its first bytes - not from what the request claims. */
function sniff(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
  const riff = String.fromCharCode(...bytes.slice(0, 4)) + String.fromCharCode(...bytes.slice(8, 12))
  if (riff === 'RIFFWEBP') return 'image/webp'
  return null
}

function checkImage(dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '')
  if (!m) return 'Send a JPG, PNG or WebP photo.'
  let bytes
  try {
    bytes = Uint8Array.from(atob(m[2].slice(0, 64)), (c) => c.charCodeAt(0))
  } catch {
    return 'That picture couldn’t be read.'
  }
  if (!sniff(bytes)) return 'That isn’t a JPG, PNG or WebP photo.'
  if ((m[2].length * 3) / 4 > MAX_IMAGE_BYTES) return 'That photo is too large. Try a smaller one.'
  return null
}

function checkPrompt(prompt) {
  if (prompt.length > PROMPT_MAX) return `Keep the description under ${PROMPT_MAX} characters.`
  const lower = prompt.toLowerCase()
  if (BLOCKED_WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(lower))) return 'That description isn’t allowed. Try different words.'
  return null
}

async function turnstileOk(token, request, env) {
  if (!env.TURNSTILE_SECRET) return true
  if (!token) return false
  const form = new FormData()
  form.append('secret', env.TURNSTILE_SECRET)
  form.append('response', token)
  form.append('remoteip', request.headers.get('CF-Connecting-IP') || '')
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
    return (await res.json()).success === true
  } catch {
    return false
  }
}

const LIMIT_WORDS = {
  visitor: 'You’ve used today’s free AI animation. Come back tomorrow - the motion effects are unlimited.',
  daily: 'Today’s AI animations are all used up. Try again tomorrow - the motion effects are unlimited.',
  budget: 'AI animations are paused for the rest of the month. The motion effects still work.',
}

// -- the routes -------------------------------------------------------------------------------------

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const origin = allowedOrigin(request, env)
    const cfg = settings(env)
    const ledger = env.LEDGER.get(env.LEDGER.idFromName('ledger'))
    const provider = cfg.mode === 'seedance' ? new Seedance(env) : new Mock(env)

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: origin ? 204 : 403,
        headers: origin
          ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
          : {},
      })
    }
    // only the Fun Bot page may use this (a script can fake this header - Turnstile is the real check)
    if (!origin) return reply({ error: 'Not allowed.' }, 403, null)

    const visitor = await visitorId(request, env)
    const day = today()
    const month = thisMonth()

    if (url.pathname === '/status' && request.method === 'GET') {
      const u = await ledger.usage({ visitor, day, month })
      const reason = !cfg.ready ? 'off' : u.mine >= cfg.perVisitor ? 'visitor' : u.today >= cfg.dailyTotal ? 'daily' : u.spent + cfg.cost > cfg.budget ? 'budget' : null
      return reply(
        { available: !reason, reason, message: reason && reason !== 'off' ? LIMIT_WORDS[reason] : null, remaining: Math.max(0, cfg.perVisitor - u.mine), perVisitor: cfg.perVisitor, resetsAt: tomorrow(), mode: cfg.mode, duration: cfg.duration },
        200,
        origin,
      )
    }

    if (url.pathname === '/animations' && request.method === 'POST') {
      if (!cfg.ready) return reply({ error: 'AI animations aren’t switched on yet.' }, 503, origin)
      if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY_BYTES) return reply({ error: 'That photo is too large. Try a smaller one.' }, 413, origin)
      let body
      try {
        const text = await request.text()
        if (text.length > MAX_BODY_BYTES) return reply({ error: 'That photo is too large. Try a smaller one.' }, 413, origin)
        body = JSON.parse(text)
      } catch {
        return reply({ error: 'That request couldn’t be read.' }, 400, origin)
      }
      const style = String(body.style || '')
      const prompt = String(body.prompt || '').trim()
      if (!(style in STYLES)) return reply({ error: 'Pick one of the styles.' }, 400, origin)
      if (style === 'custom' && !prompt) return reply({ error: 'Describe how it should move.' }, 400, origin)
      const problem = checkImage(body.image) || checkPrompt(prompt)
      if (problem) return reply({ error: problem }, 400, origin)
      if (!(await turnstileOk(body.turnstile, request, env))) return reply({ error: 'Please complete the quick check and try again.' }, 403, origin)

      const held = await ledger.reserve({ visitor, day, month, cost: cfg.cost, perVisitor: cfg.perVisitor, dailyTotal: cfg.dailyTotal, budget: cfg.budget })
      if (!held.ok) return reply({ error: LIMIT_WORDS[held.reason], reason: held.reason }, 429, origin)
      let id
      try {
        id = await provider.submit({ image: body.image, style, prompt, duration: cfg.duration, resolution: cfg.resolution })
      } catch (error) {
        await ledger.release({ visitor, day, month, cost: cfg.cost })
        return reply({ error: error instanceof ProviderError ? error.message : 'Something went wrong. Try again soon.' }, error.status || 502, origin)
      }
      await ledger.addTask({ id, visitor, day, month, cost: cfg.cost })
      return reply({ id }, 202, origin)
    }

    const match = /^\/animations\/([\w.-]{1,128})(\/video)?$/.exec(url.pathname)
    if (match && request.method === 'GET') {
      let task = await ledger.getTask(match[1])
      if (!task || task.visitor !== visitor) return reply({ error: 'Not found.' }, 404, origin)

      if (match[2]) {
        if (task.status !== 'succeeded') return reply({ error: 'Not ready yet.' }, 409, origin)
        try {
          const video = await provider.video(task.video_url)
          return reply(video, 200, origin, { 'Content-Type': 'video/mp4', 'Cache-Control': 'private, max-age=3600' })
        } catch (error) {
          return reply({ error: error.message }, error.status || 502, origin)
        }
      }

      if (task.status === 'running') {
        try {
          const state = await provider.poll(task.id)
          if (state.status === 'succeeded') task = await ledger.finish({ id: task.id, status: 'succeeded', videoUrl: state.videoUrl })
          else if (state.status === 'failed') task = await ledger.finish({ id: task.id, status: 'failed', error: state.error })
          else if (Date.now() - task.created > GIVE_UP_MINUTES * 60_000)
            // it may have been charged, so the money isn't given back - only the visitor's turn
            task = await ledger.finish({ id: task.id, status: 'failed', error: 'That took too long. Try again.', refundCost: false })
        } catch (error) {
          if (!(error instanceof ProviderError)) throw error
          // a hiccup while checking: report it as still running, and check again next time
        }
      }
      const elapsed = (Date.now() - task.created) / 1000
      const typical = cfg.mode === 'mock' ? Number(env.MOCK_SECONDS ?? 6) : TYPICAL_SECONDS
      return reply(
        {
          status: task.status,
          progress: task.status === 'succeeded' ? 1 : Math.min(0.92, 0.08 + (0.84 * elapsed) / typical),
          error: task.status === 'failed' ? task.error : undefined,
        },
        200,
        origin,
      )
    }

    return reply({ error: 'Not found.' }, 404, origin)
  },
}
