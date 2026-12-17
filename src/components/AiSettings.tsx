import { useState } from 'react'
import { useStore } from '../store'
import { MODEL_SUGGESTIONS } from '../constants'
import { Modal } from './Modal'

export function AiKeyFields() {
  const ai = useStore((s) => s.ai)
  const setAi = useStore((s) => s.setAi)
  const [show, setShow] = useState(false)
  return (
    <div className="space-y-3">
      <div>
        <span className="label">API key Anthropic</span>
        <div className="flex gap-2">
          <input
            aria-label="API key"
            type={show ? 'text' : 'password'}
            className="input font-mono"
            value={ai.apiKey}
            onChange={(e) => setAi({ apiKey: e.target.value.trim() })}
            placeholder="sk-ant-…"
            autoComplete="off"
            spellCheck={false}
          />
          <button className="btn shrink-0" onClick={() => setShow((v) => !v)}>
            {show ? 'Sembunyikan' : 'Tampilkan'}
          </button>
        </div>
      </div>
      <div>
        <span className="label">Model</span>
        <input aria-label="Model" className="input font-mono" list="model-list" value={ai.model} onChange={(e) => setAi({ model: e.target.value.trim() })} spellCheck={false} />
        <datalist id="model-list">
          {MODEL_SUGGESTIONS.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </div>
      <p className="text-[11.5px] leading-relaxed text-mute">
        Kunci disimpan hanya di perangkat ini (tidak ikut file ekspor JSON) dan dikirim langsung ke api.anthropic.com. Buat di console.anthropic.com → API Keys. Setiap pembuatan storyboard
        memakai kuota berbayar sesuai model; Sonnet adalah pilihan seimbang.
      </p>
    </div>
  )
}

export function ApiKeyDialog() {
  const dialog = useStore((s) => s.dialog)
  const setDialog = useStore((s) => s.setDialog)
  if (dialog !== 'key') return null
  return (
    <Modal
      title="Pengaturan AI"
      width="max-w-lg"
      onClose={() => setDialog(null)}
      footer={
        <button className="btn btn-primary" onClick={() => setDialog(null)}>
          Selesai
        </button>
      }
    >
      <AiKeyFields />
    </Modal>
  )
}
