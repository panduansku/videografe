import { useEffect, useState } from 'react'
import { useActive, useStore } from '../store'
import { AiError, generateMusicPlan } from '../lib/ai'
import { isPreviewPlaying, startPreview, stopPreview } from '../lib/music'
import type { MusicPlan } from '../types'
import { Icon } from './Icon'
import { Modal } from './Modal'

export function MusicPanel() {
  const open = useStore((s) => s.musicOpen)
  if (!open) return null
  return <Panel />
}

function Panel() {
  const project = useActive()
  const ai = useStore((s) => s.ai)
  const st = useStore.getState
  const plan = project.music
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [energy, setEnergy] = useState(3)

  useEffect(() => () => stopPreview(), [])

  const close = () => {
    stopPreview()
    st().setMusicOpen(false)
  }

  const generate = async () => {
    if (!ai.apiKey) {
      st().setDialog('key')
      return
    }
    setBusy(true)
    try {
      st().setProjectMusic(await generateMusicPlan(ai, project))
    } catch (e) {
      st().notify(e instanceof AiError || e instanceof Error ? e.message : 'Gagal membuat rencana musik.')
    } finally {
      setBusy(false)
    }
  }

  const togglePlay = () => {
    if (!plan) return
    if (isPreviewPlaying()) {
      stopPreview()
      setPlaying(false)
    } else {
      startPreview(plan, energy)
      setPlaying(true)
    }
  }

  const patch = (p: Partial<MusicPlan>) => plan && st().setProjectMusic({ ...plan, ...p })

  return (
    <Modal title="Rencana Musik" width="max-w-3xl" onClose={close}>
      {!plan ? (
        <div className="space-y-3 py-2 text-center">
          <p className="text-[13px] text-mute">Belum ada rencana musik untuk proyek ini. AI bisa menyusunnya dari cerita dan scene yang ada.</p>
          <button className="btn btn-primary" disabled={busy} onClick={generate}>
            <Icon name="spark" size={15} /> {busy ? 'Menyusun…' : 'Buat rencana musik (AI)'}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border border-line bg-bg/50 p-3">
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn btn-primary" onClick={togglePlay} aria-label="Pratinjau musik">
                <Icon name={playing ? 'stop' : 'play'} size={14} /> {playing ? 'Hentikan' : 'Dengarkan pratinjau'}
              </button>
              <label className="flex items-center gap-2 text-[12px] text-mute">
                Energi
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={energy}
                  onChange={(e) => {
                    setEnergy(Number(e.target.value))
                    if (isPreviewPlaying()) {
                      startPreview(plan, Number(e.target.value))
                    }
                  }}
                  className="w-24 accent-[#f2b04b]"
                />
                <span className="font-mono text-text">{energy}</span>
              </label>
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-mute">
              Pratinjau ini sintesis sederhana untuk merasakan tempo, nada dasar, dan energi — bukan lagu jadi. Untuk lagu sungguhan, salin prompt di bawah ke generator musik AI (mis. Suno atau Udio)
              atau berikan arahan ini ke komposer.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <span className="label">Tempo (BPM)</span>
              <input type="number" className="input font-mono" min={40} max={200} value={plan.bpm} onChange={(e) => patch({ bpm: Math.min(200, Math.max(40, Number(e.target.value) || 100)) })} />
            </div>
            <div>
              <span className="label">Nada dasar</span>
              <input className="input font-mono" value={plan.key} onChange={(e) => patch({ key: e.target.value })} />
            </div>
            <div>
              <span className="label">Mode</span>
              <select className="input" value={plan.mode} onChange={(e) => patch({ mode: e.target.value as 'major' | 'minor' })}>
                <option value="major">Mayor (cerah)</option>
                <option value="minor">Minor (gelap)</option>
              </select>
            </div>
            <div>
              <span className="label">Mood</span>
              <input className="input" value={plan.mood} onChange={(e) => patch({ mood: e.target.value })} />
            </div>
          </div>

          <div>
            <span className="label">Arahan musik</span>
            <textarea className="input min-h-[64px] resize-y" value={plan.brief} onChange={(e) => patch({ brief: e.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className="label">Instrumen</span>
              <textarea className="input min-h-[56px] resize-y" value={plan.instruments} onChange={(e) => patch({ instruments: e.target.value })} />
            </div>
            <div>
              <span className="label">Struktur dinamika</span>
              <textarea className="input min-h-[56px] resize-y" value={plan.structure} onChange={(e) => patch({ structure: e.target.value })} />
            </div>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="label !mb-0">Prompt generator musik AI (Suno/Udio)</span>
              <button
                className="btn !py-1"
                onClick={() => {
                  void navigator.clipboard?.writeText(plan.prompt).then(
                    () => st().notify('Prompt disalin.'),
                    () => st().notify('Salin manual: tahan teks lalu pilih Salin.'),
                  )
                }}
              >
                <Icon name="copy" size={13} /> Salin
              </button>
            </div>
            <textarea className="input min-h-[72px] resize-y font-mono text-[12px]" value={plan.prompt} onChange={(e) => patch({ prompt: e.target.value })} />
          </div>

          {plan.cues.length > 0 && (
            <div>
              <span className="label">Cue per scene</span>
              <div className="overflow-hidden rounded-lg border border-line">
                {plan.cues.map((c, i) => (
                  <div key={i} className="grid grid-cols-[56px_1fr] gap-x-3 border-b border-line px-3 py-2 text-[12px] last:border-b-0">
                    <span className="font-mono font-bold text-accent">SC-{c.scene}</span>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="chip chip-cyan">{c.mood}</span>
                        <span className="chip chip-mute">{c.bpm} BPM</span>
                        <span className="chip chip-accent">Energi {c.energy}/5</span>
                      </div>
                      <p className="mt-1 text-mute">
                        {c.instruments}
                        {c.notes ? ` — ${c.notes}` : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-between">
            <button className="btn" disabled={busy} onClick={generate}>
              <Icon name="spark" size={14} /> {busy ? 'Menyusun…' : 'Buat ulang (AI)'}
            </button>
            <button className="btn btn-ghost hover:!text-red-400" onClick={() => window.confirm('Hapus rencana musik?') && (stopPreview(), setPlaying(false), st().setProjectMusic(null))}>
              <Icon name="trash" size={14} /> Hapus
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
