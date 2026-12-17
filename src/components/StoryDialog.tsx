import { useRef, useState } from 'react'
import { useStore } from '../store'
import { ASPECTS, FPS_OPTIONS } from '../constants'
import { AiError, generateStoryboard, type Progress } from '../lib/ai'
import type { AspectRatio } from '../types'
import { AiKeyFields } from './AiSettings'
import { Icon } from './Icon'
import { Modal } from './Modal'

const DURATIONS = [15, 30, 60, 90, 120, 180, 300]
const SHOT_COUNTS: (number | 'auto')[] = ['auto', 6, 8, 10, 12, 16, 20, 30]

export function StoryDialog() {
  const dialog = useStore((s) => s.dialog)
  if (dialog !== 'story') return null
  return <StoryForm />
}

function StoryForm() {
  const setDialog = useStore((s) => s.setDialog)
  const ai = useStore((s) => s.ai)
  const [title, setTitle] = useState('')
  const [story, setStory] = useState('')
  const [style, setStyle] = useState('')
  const [seconds, setSeconds] = useState(60)
  const [shotCount, setShotCount] = useState<number | 'auto'>('auto')
  const [aspect, setAspect] = useState<AspectRatio>('16:9')
  const [fps, setFps] = useState(24)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [error, setError] = useState('')
  const ctrl = useRef<AbortController | null>(null)
  const busy = progress !== null

  const canRun = story.trim().length >= 20 && ai.apiKey.length > 10

  const run = async () => {
    setError('')
    const c = new AbortController()
    ctrl.current = c
    setProgress({ phase: 'shots', done: 0, total: 1, message: 'Menghubungi AI…' })
    try {
      const { project, failed } = await generateStoryboard({ title, story, style, targetSeconds: seconds, shotCount, aspect, fps }, ai, setProgress, c.signal)
      const st = useStore.getState()
      st.addImportedProject(project)
      st.setDialog(null)
      st.notify(failed ? `Storyboard dibuat. ${failed} sketsa belum jadi — gunakan "Sketsa AI" per shot.` : 'Storyboard, sketsa, dan rencana musik selesai dibuat.')
    } catch (e) {
      if (c.signal.aborted && !(e instanceof AiError && e.fatal)) setError('')
      else setError(e instanceof Error ? e.message : 'Terjadi kesalahan tak terduga.')
      setProgress(null)
    }
  }

  if (busy) {
    const pct = progress.phase === 'shots' ? 8 : 10 + Math.round((progress.done / Math.max(1, progress.total)) * 90)
    return (
      <Modal title="Membuat storyboard…" width="max-w-md" locked onClose={() => {}}>
        <div className="space-y-4 py-2">
          <p className="text-[13px]">{progress.message}</p>
          <div className="h-2 overflow-hidden rounded-full bg-panel2">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-[11.5px] text-mute">Biasanya 1–3 menit. Jangan tutup aplikasi.</p>
          {progress.phase === 'sketch' && (
            <button className="btn" onClick={() => ctrl.current?.abort()}>
              Lewati sisa sketsa & buka sekarang
            </button>
          )}
          {progress.phase === 'shots' && (
            <button className="btn btn-ghost" onClick={() => ctrl.current?.abort()}>
              Batal
            </button>
          )}
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      title="Buat storyboard dari cerita"
      onClose={() => setDialog(null)}
      footer={
        <>
          <button className="btn btn-ghost" onClick={() => setDialog(null)}>
            Batal
          </button>
          <button className="btn btn-primary" disabled={!canRun} onClick={run}>
            <Icon name="spark" size={15} /> Buat Storyboard
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <span className="label">Judul (opsional)</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="mis. Pulang ke Desa" />
        </div>
        <div>
          <span className="label">Cerita / rencana film</span>
          <textarea
            aria-label="Cerita"
            className="input min-h-[170px] resize-y"
            value={story}
            onChange={(e) => setStory(e.target.value)}
            placeholder="Tulis ceritanya: tokoh, lokasi, alur kejadian, suasana, dan pesan akhir. Semakin jelas, semakin tepat storyboard-nya (min. 20 karakter)."
          />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="col-span-2">
            <span className="label">Gaya visual / genre</span>
            <input className="input" value={style} onChange={(e) => setStyle(e.target.value)} placeholder="mis. sinematik hangat, dokumenter" />
          </div>
          <div>
            <span className="label">Target durasi</span>
            <select className="input" value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
              {DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {d >= 60 ? `${d / 60} menit` : `${d} detik`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="label">Jumlah shot</span>
            <select className="input" value={String(shotCount)} onChange={(e) => setShotCount(e.target.value === 'auto' ? 'auto' : Number(e.target.value))}>
              {SHOT_COUNTS.map((n) => (
                <option key={n} value={String(n)}>
                  {n === 'auto' ? 'Otomatis' : n}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-2">
            <span className="label">Aspect ratio</span>
            <select className="input" value={aspect} onChange={(e) => setAspect(e.target.value as AspectRatio)}>
              {ASPECTS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-2">
            <span className="label">Frame rate</span>
            <select className="input" value={fps} onChange={(e) => setFps(Number(e.target.value))}>
              {FPS_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {f} fps
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-lg border border-line bg-bg/50 p-3">
          <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-accent2">Koneksi AI</h3>
          <AiKeyFields />
        </div>

        {error && (
          <div role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-[12.5px] text-red-300">
            {error}
          </div>
        )}
        <p className="text-[11.5px] leading-relaxed text-mute">
          Hasil: daftar shot lengkap (size, angle, gerakan, lensa, lighting, audio), sketsa garis tiap frame, dan rencana musik. Sketsa berupa gambar garis sederhana sebagai panduan komposisi, bisa
          dibuat ulang per shot atau dikoreksi dengan anotasi.
        </p>
      </div>
    </Modal>
  )
}
