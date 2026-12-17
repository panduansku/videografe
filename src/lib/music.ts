// Pratinjau musik sederhana (sintesis WebAudio): untuk merasakan tempo, nada dasar, dan energi.
// Ini BUKAN lagu jadi. Untuk lagu sungguhan, pakai prompt di Rencana Musik pada generator musik AI.

const NOTES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

let ctx: AudioContext | null = null
let timer: number | undefined
let playing = false

export const isPreviewPlaying = (): boolean => playing

export function stopPreview(): void {
  window.clearInterval(timer)
  timer = undefined
  playing = false
  if (ctx) {
    void ctx.close().catch(() => {})
    ctx = null
  }
}

const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12)

function tonicOf(key: string): number {
  const m = key.trim().match(/^([A-Ga-g])([#b]?)/)
  if (!m) return 0
  let n = NOTES[m[1].toUpperCase()]
  if (m[2] === '#') n += 1
  if (m[2] === 'b') n -= 1
  return (n + 12) % 12
}

export function startPreview(plan: { bpm: number; key: string; mode: 'major' | 'minor' }, energy: number): void {
  stopPreview()
  const AC = window.AudioContext || (window as any).webkitAudioContext
  if (!AC) return
  const c: AudioContext = new AC()
  ctx = c
  playing = true

  const master = c.createGain()
  master.gain.value = 0.22
  const comp = c.createDynamicsCompressor()
  master.connect(comp)
  comp.connect(c.destination)

  const bpm = Math.min(200, Math.max(40, plan.bpm || 100))
  const beat = 60 / bpm
  const bar = beat * 4
  const tonic = 48 + tonicOf(plan.key) // C3 + nada dasar
  // I-V-vi-IV (mayor) atau i-VI-III-VII (minor)
  const prog =
    plan.mode === 'minor'
      ? [
          { r: 0, t: [0, 3, 7] },
          { r: 8, t: [0, 4, 7] },
          { r: 3, t: [0, 4, 7] },
          { r: 10, t: [0, 4, 7] },
        ]
      : [
          { r: 0, t: [0, 4, 7] },
          { r: 7, t: [0, 4, 7] },
          { r: 9, t: [0, 3, 7] },
          { r: 5, t: [0, 4, 7] },
        ]

  const tone = (type: OscillatorType, freq: number, t0: number, dur: number, vol: number, attack = 0.02) => {
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.linearRampToValueAtTime(vol, t0 + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    o.connect(g)
    g.connect(master)
    o.start(t0)
    o.stop(t0 + dur + 0.05)
  }

  let barIdx = 0
  let nextT = c.currentTime + 0.1

  const scheduleBar = (t0: number, i: number) => {
    const ch = prog[i % prog.length]
    const root = tonic + ch.r
    // pad
    for (const iv of ch.t) tone('triangle', midiToFreq(root + 12 + iv), t0, bar * 0.98, 0.12, Math.min(0.5, bar * 0.2))
    // bass
    tone('sine', midiToFreq(root - 12), t0, beat * 1.9, 0.3)
    tone('sine', midiToFreq(root - 12), t0 + beat * 2, beat * 1.9, 0.26)
    // arpeggio untuk energi sedang ke atas
    if (energy >= 3) {
      for (let k = 0; k < 8; k++) {
        const iv = ch.t[k % 3] + (k % 6 >= 3 ? 12 : 0)
        tone('triangle', midiToFreq(root + 24 + iv), t0 + (k * beat) / 2, beat * 0.45, 0.07)
      }
    }
    // denyut ritmis untuk energi tinggi
    if (energy >= 4) {
      for (let k = 0; k < 4; k++) tone('sine', 60, t0 + k * beat, 0.12, 0.45, 0.005)
    }
  }

  timer = window.setInterval(() => {
    while (nextT < c.currentTime + 0.6) {
      scheduleBar(nextT, barIdx++)
      nextT += bar
    }
  }, 150)
}
