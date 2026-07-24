let ctx: AudioContext | null = null

function getCtx(): AudioContext {
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function tone(freq: number, duration: number, delay = 0, type: OscillatorType = 'sine', volume = 0.15) {
  const audioCtx = getCtx()
  const osc = audioCtx.createOscillator()
  const gain = audioCtx.createGain()
  osc.type = type
  osc.frequency.value = freq
  const startTime = audioCtx.currentTime + delay
  gain.gain.setValueAtTime(volume, startTime)
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration)
  osc.connect(gain)
  gain.connect(audioCtx.destination)
  osc.start(startTime)
  osc.stop(startTime + duration)
}

export const sounds = {
  move: () => tone(420, 0.09, 0, 'sine', 0.12),
  capture: () => tone(280, 0.12, 0, 'square', 0.08),
  check: () => {
    tone(660, 0.08, 0, 'sine', 0.14)
    tone(520, 0.1, 0.09, 'sine', 0.14)
  },
  gameEnd: () => {
    tone(660, 0.12, 0, 'sine', 0.14)
    tone(520, 0.12, 0.13, 'sine', 0.14)
    tone(392, 0.2, 0.26, 'sine', 0.14)
  },
}
