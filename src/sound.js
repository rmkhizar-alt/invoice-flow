// Short sounds made with Web Audio, so there are no audio files to ship.
const KEY = 'invoiceflow-muted'
let ctx
let last = 0
let muted = false
try { muted = localStorage.getItem(KEY) === '1' } catch { /* storage blocked */ }

export const isMuted = () => muted
export function setMuted(v) {
  muted = v
  try { localStorage.setItem(KEY, v ? '1' : '0') } catch { /* storage blocked */ }
}

// Each note is [frequency Hz, start s, length s].
const SOUNDS = {
  tap: [[620, 0, 0.06]],
  open: [[440, 0, 0.08], [660, 0.05, 0.12]],
  close: [[660, 0, 0.08], [440, 0.05, 0.12]],
  ok: [[523, 0, 0.12], [659, 0.08, 0.12], [784, 0.16, 0.22]],
  error: [[220, 0, 0.16], [165, 0.13, 0.24]],
}

export function play(name) {
  // A click that already made its own sound does not also tap.
  if (muted || !window.AudioContext || (name === 'tap' && performance.now() - last < 60)) return
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') ctx.resume()
  for (const [freq, at, length] of SOUNDS[name]) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const t = ctx.currentTime + at
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.07, t + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + length)
  }
  last = performance.now() // after scheduling: the first AudioContext is slow to create
}
