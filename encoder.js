// Turns frames into a looping GIF, in a background thread so the page stays responsive.
// Receives { frames: [ArrayBuffer RGBA...], width, height, delay } and replies with progress
// messages and finally { gif: ArrayBuffer }.
import { GIFEncoder, applyPalette, quantize } from './vendor/gifenc.esm.js'

export function encode({ frames, width, height, delay }, onProgress = () => {}) {
  const gif = GIFEncoder()
  frames.forEach((buffer, i) => {
    const rgba = new Uint8Array(buffer)
    const palette = quantize(rgba, 256)
    const index = applyPalette(rgba, palette)
    // repeat: 0 writes the "loop forever" block into the first frame
    gif.writeFrame(index, width, height, { palette, delay, repeat: 0 })
    onProgress((i + 1) / frames.length)
  })
  gif.finish()
  return gif.bytes()
}

// when loaded as a worker
if (typeof self !== 'undefined' && typeof window === 'undefined') {
  self.onmessage = (event) => {
    try {
      const bytes = encode(event.data, (p) => self.postMessage({ progress: p }))
      self.postMessage({ gif: bytes.buffer }, [bytes.buffer])
    } catch (error) {
      self.postMessage({ error: String(error?.message || error) })
    }
  }
}
