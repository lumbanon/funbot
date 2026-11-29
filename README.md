# Fun Bot

**Turn a photo into a looping GIF**, right in your browser: **https://lumbanon.github.io/funbot/**

A little fun from [Kalunox](https://kalunox.com).

- Pick how the photo moves: wave, dance, laugh, jump, bring it to life, cinematic, or cute, or a trending dance: the Scuba dance, the 6 7 dance, the Slickback or the Griddy.
- Or choose **Custom** and mix your own: sway, bounce, zoom, tilt and shake, with hearts, sparkles, bubbles or
  letterbox bars.
- Add text: several text boxes you drag anywhere on the live preview (they snap to the middle), resize from the corner, and style with a font, colour, outline, shadow or highlight, and a looping animation (pop, wiggle, bounce, type in, or rainbow colours).
- Pick a colour filter (warm, black & white, vintage, cool) and a speed.
- A live preview shows the animation as you change things.
- It's free, with no sign-up.
- **Your photo never leaves your device.** The animation and the GIF are made in the browser; nothing
  is uploaded.

## How it works

The animation is drawn on a canvas, one frame at a time (`animate.js`); the text editor and its drag handles are in `texts.js`. Each style moves, tilts, zooms
or decorates the picture in a seamless loop, so the GIF repeats without a jump. The frames are then
encoded into a GIF in a background thread (`encoder.js`) with
[gifenc](https://github.com/mattdesl/gifenc) (MIT, in `vendor/`). The GIF is set to loop forever.

These are motion effects, not AI-generated video. The AI version of Fun Bot belongs to the Kalunox
platform; it needs a server, because its API key must stay secret.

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
