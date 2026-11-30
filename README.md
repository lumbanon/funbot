# Fun Bot

**Turn a photo into a looping GIF**, right in your browser: **https://lumbanon.github.io/funbot/**

A little fun from [Kalunox](https://kalunox.com).

- Pick a simple motion effect: wave, dance, laugh, jump, bring it to life, cinematic, or cute.
- Add text: several text boxes you drag anywhere on the live preview (they snap to the middle), resize from the corner, and style with a font, colour, outline, shadow or highlight, and a looping animation (pop, wiggle, bounce, type in, or rainbow colours).
- Pick a colour filter (warm, black & white, vintage, cool) and a speed.
- A live preview shows the animation as you change things.
- It's free, with no sign-up.
- **With the motion effects, your photo never leaves your device.** The animation and the GIF are made
  in the browser; nothing is uploaded.
- **AI animation** (optional, once the Worker below is set up): Seedance really animates the photo,
  with a small free allowance per visitor per day. The text, colour and GIF are still added in the browser.
  It has its own list of 11 TikTok dance presets (Deck the Halls, Babydoll Two Step, Zany, Dame Hombro,
  Bow Bow Bow, Can I Ride, Nicole Kidman, Bicep Heart, Hawak Mo Ang Beat, 67 and the Scuba dance), or
  describe your own.

## How it works

The animation is drawn on a canvas, one frame at a time (`animate.js`); the text editor and its drag handles are in `texts.js`. Each style moves, tilts, zooms
or decorates the picture in a seamless loop, so the GIF repeats without a jump. The frames are then
encoded into a GIF in a background thread (`encoder.js`) with
[gifenc](https://github.com/mattdesl/gifenc) (MIT, in `vendor/`). The GIF is set to loop forever.

## AI animations: the Worker (`worker/`)

The Seedance API key must stay secret, and everything on GitHub Pages is public, so the key lives in a
small **Cloudflare Worker** instead. The page sends it the photo; the Worker checks the limits, asks
Seedance for a short video and hands the video back; the page turns it into the GIF (`ai.js`).

The Worker keeps per-visitor, per-day and per-month limits (`wrangler.jsonc`: `PER_VISITOR_DAILY`,
`DAILY_TOTAL`, `MONTHLY_BUDGET_USD`) and only answers the pages in `ALLOWED_ORIGINS`.

**1. Deploy it, in free mock mode** (a sample video, no Seedance calls, costs nothing):

```bash
cd worker
npm install
npx wrangler login      # once: opens Cloudflare in the browser
npx wrangler deploy     # prints the Worker's address, e.g. https://funbot-ai.<you>.workers.dev
```

**2. Point the page at it:** put that address in `WORKER_URL` at the top of `ai.js`, commit and push.
The page now shows "AI animation ✨ - Practice mode".

**3. Switch on Seedance (paid: each animation costs money):**

```bash
npx wrangler secret put SEEDANCE_API_KEY   # paste the key when asked - never in a file
```

then in `wrangler.jsonc` set `MODE` to `"seedance"`, `SEEDANCE_MODEL` to your image-to-video model id
and `COST_PER_SECOND_USD` to its price (both from the BytePlus ModelArk console), and
`npx wrangler deploy` again. Until all three are set, seedance mode stays off and nothing is sent.

**Testing locally:** `cp .dev.vars.example .dev.vars`, `npx wrangler dev`, serve the page, and open
`http://localhost:8000/?ai=http://127.0.0.1:8787`.

## Running it locally

It's plain HTML, CSS and JavaScript, with no build step. Browsers only load the modules over HTTP,
so serve the folder rather than opening the file directly:

```bash
python -m http.server 8000
# then open http://localhost:8000
```

## Publishing

GitHub Pages publishes the `main` branch from the repository root (Settings → Pages). Every push
updates https://lumbanon.github.io/funbot/.
