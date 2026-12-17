import { ANGLES, MOVEMENTS, SHOT_SIZES, ratioOf } from '../constants'
import type { AspectRatio, MusicPlan, Project, Shot } from '../types'
import { normalizeMusic, normalizeProject, shotLabel, withNumbers } from './project'

export interface AiSettings {
  apiKey: string
  model: string
}

export interface StoryInput {
  title: string
  story: string
  style: string
  targetSeconds: number
  shotCount: number | 'auto'
  aspect: AspectRatio
  fps: number
}

export interface Progress {
  phase: 'shots' | 'sketch'
  done: number
  total: number
  message: string
}

export class AiError extends Error {
  fatal: boolean
  constructor(message: string, fatal = false) {
    super(message)
    this.fatal = fatal
  }
}

const API_URL = 'https://api.anthropic.com/v1/messages'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type ToolDef = { name: string; description: string; input_schema: Record<string, unknown> }

function explain(status: number, text: string): AiError {
  let detail = ''
  try {
    detail = JSON.parse(text)?.error?.message ?? ''
  } catch {
    /* abaikan */
  }
  if (status === 401) return new AiError('API key tidak valid. Periksa kembali di Pengaturan AI.', true)
  if (status === 403) return new AiError('Akses ditolak untuk API key ini.', true)
  if (status === 404) return new AiError('Model tidak ditemukan. Periksa nama model di Pengaturan AI.', true)
  if (status === 429) return new AiError('Terlalu banyak permintaan atau kuota habis. Tunggu sebentar lalu coba lagi.')
  if (status === 529 || status >= 500) return new AiError('Server Anthropic sedang sibuk. Coba lagi sebentar lagi.')
  return new AiError(`Permintaan ditolak (${status})${detail ? ': ' + detail : ''}`, status === 400 && /credit|billing/i.test(detail))
}

/** Satu panggilan Messages API yang memaksa keluaran terstruktur lewat tool. Mengembalikan input tool. */
async function callClaude(ai: AiSettings, req: { system: string; user: string; tool: ToolDef; maxTokens: number }): Promise<any> {
  if (!ai.apiKey) throw new AiError('API key belum diisi.', true)
  const body = JSON.stringify({
    model: ai.model,
    max_tokens: req.maxTokens,
    system: req.system,
    messages: [{ role: 'user', content: req.user }],
    tools: [req.tool],
    tool_choice: { type: 'tool', name: req.tool.name },
  })

  for (let attempt = 0; ; attempt++) {
    let res: { status: number; text: string }
    try {
      if (window.shotflow?.aiRequest) {
        res = await window.shotflow.aiRequest({ apiKey: ai.apiKey, body })
      } else {
        const r = await fetch(API_URL, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': ai.apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true',
          },
          body,
        })
        res = { status: r.status, text: await r.text() }
      }
    } catch {
      if (attempt < 2) {
        await sleep(1500 * (attempt + 1))
        continue
      }
      throw new AiError('Tidak dapat terhubung ke Anthropic. Periksa koneksi internet.')
    }

    if (res.status === 200) {
      let data: any
      try {
        data = JSON.parse(res.text)
      } catch {
        throw new AiError('Respons AI tidak dapat dibaca.')
      }
      const block = Array.isArray(data?.content) ? data.content.find((b: any) => b?.type === 'tool_use') : null
      if (!block?.input) throw new AiError('Respons AI tidak berisi hasil terstruktur. Coba lagi.')
      if (data.stop_reason === 'max_tokens') throw new AiError('Hasil AI terpotong (terlalu panjang). Coba kurangi jumlah shot atau persingkat cerita.')
      return block.input
    }

    if ((res.status === 429 || res.status === 529 || res.status >= 500) && attempt < 2) {
      await sleep(2500 * (attempt + 1))
      continue
    }
    throw explain(res.status, res.text)
  }
}

// ---------- skema keluaran ----------
const MUSIC_SCHEMA = {
  type: 'object',
  required: ['brief', 'mood', 'bpm', 'key', 'mode', 'instruments', 'structure', 'prompt', 'cues'],
  properties: {
    brief: { type: 'string', description: 'Arahan musik menyeluruh (Bahasa Indonesia, 2-3 kalimat)' },
    mood: { type: 'string' },
    bpm: { type: 'number' },
    key: { type: 'string', description: 'Nada dasar, mis. "D" atau "F#"' },
    mode: { type: 'string', enum: ['major', 'minor'] },
    instruments: { type: 'string' },
    structure: { type: 'string', description: 'Struktur dinamika sepanjang video, mis. intro lembut -> build -> klimaks -> outro' },
    prompt: { type: 'string', description: 'Prompt bahasa Inggris siap tempel ke generator musik AI (Suno/Udio), tanpa nama artis' },
    cues: {
      type: 'array',
      items: {
        type: 'object',
        required: ['scene', 'mood', 'energy', 'bpm', 'instruments', 'notes'],
        properties: {
          scene: { type: 'string', description: 'Nomor scene, mis. "01"' },
          mood: { type: 'string' },
          energy: { type: 'integer', minimum: 1, maximum: 5 },
          bpm: { type: 'number' },
          instruments: { type: 'string' },
          notes: { type: 'string' },
        },
      },
    },
  },
}

const STORYBOARD_TOOL: ToolDef = {
  name: 'create_storyboard',
  description: 'Menyerahkan storyboard lengkap: daftar shot dan rencana musik.',
  input_schema: {
    type: 'object',
    required: ['title', 'logline', 'defaultLens', 'shots', 'music'],
    properties: {
      title: { type: 'string' },
      logline: { type: 'string', description: 'Ringkasan 1 kalimat + gaya visual' },
      defaultLens: { type: 'string' },
      shots: {
        type: 'array',
        items: {
          type: 'object',
          required: ['scene', 'size', 'angle', 'movement', 'lens', 'lighting', 'audio', 'notes', 'duration', 'sketchBrief'],
          properties: {
            scene: { type: 'string', description: 'Nomor scene dua digit, mis. "01"' },
            size: { type: 'string', enum: SHOT_SIZES.map((s) => s.value) },
            angle: { type: 'string', enum: ANGLES },
            movement: { type: 'string', enum: MOVEMENTS },
            lens: { type: 'string' },
            lighting: { type: 'string' },
            audio: { type: 'string' },
            notes: { type: 'string' },
            duration: { type: 'number', description: 'Detik' },
            sketchBrief: { type: 'string', description: 'Instruksi komposisi untuk menggambar sketsa (bahasa Inggris, 1-2 kalimat)' },
          },
        },
      },
      music: MUSIC_SCHEMA,
    },
  },
}

const SKETCH_TOOL: ToolDef = {
  name: 'submit_sketch',
  description: 'Menyerahkan sketsa frame storyboard sebagai string SVG.',
  input_schema: { type: 'object', required: ['svg'], properties: { svg: { type: 'string' } } },
}

const MUSIC_TOOL: ToolDef = {
  name: 'plan_music',
  description: 'Menyerahkan rencana musik untuk video.',
  input_schema: MUSIC_SCHEMA,
}

// ---------- prompt ----------
const STORY_SYSTEM = `Kamu adalah sutradara dan storyboard artist profesional yang memahami produksi video di lapangan.
Ubah cerita atau rencana film dari pengguna menjadi storyboard shot-by-shot yang lengkap dan bisa langsung dipakai syuting.

Aturan:
- Pecah cerita menjadi scene (nomor dua digit: "01", "02", ...) dan shot berurutan. Setiap shot punya satu tujuan naratif yang jelas.
- Variasikan shot size, angle, dan movement secara sinematik; jangan semuanya sama. Gunakan hanya nilai enum yang disediakan.
- Durasi (detik) tiap shot realistis; total durasi mendekati target pengguna.
- notes: aksi, blocking, ekspresi, properti (Bahasa Indonesia, 1-2 kalimat).
- lighting: pencahayaan/mood singkat. audio: dialog/VO/SFX singkat per shot (boleh kosong bila sunyi).
- lens: rekomendasi focal length (mis. "35mm", "85mm", "24-70mm").
- sketchBrief: instruksi komposisi untuk menggambar sketsa frame (Bahasa Inggris, 1-2 kalimat): subjek, posisi di frame, latar, kedalaman. Hanya hal yang bisa digambar dengan garis sederhana.
- music: rencana musik menyeluruh sesuai mood cerita (tempo, nada dasar, instrumen, struktur dinamika), prompt bahasa Inggris siap tempel ke generator musik AI, dan cue per scene.
Jawab HANYA lewat tool create_storyboard.`

function storyUser(i: StoryInput): string {
  const count = i.shotCount === 'auto' ? 'Tentukan jumlah shot yang tepat (kira-kira 1 shot per 3-6 detik).' : `Buat sekitar ${i.shotCount} shot.`
  return [
    i.title.trim() ? `Judul: ${i.title.trim()}` : '',
    `Target durasi total: sekitar ${i.targetSeconds} detik. ${count}`,
    `Aspect ratio: ${i.aspect}, frame rate: ${i.fps} fps.`,
    i.style.trim() ? `Gaya visual / genre: ${i.style.trim()}` : '',
    '',
    'CERITA / RENCANA:',
    i.story.trim(),
  ]
    .filter((l, idx) => l !== '' || idx > 0)
    .join('\n')
}

const sketchSystem = (H: number) => `You are a storyboard sketch artist. Draw ONE storyboard frame as a clean SVG line drawing and return it through the submit_sketch tool.
Canvas: viewBox="0 0 1000 ${H}" (this is the frame).
Rules:
- First element: <rect width="1000" height="${H}" fill="#f1eee6"/> as the paper.
- Ink: stroke="#1f2328", stroke-width 3-5, stroke-linecap="round", stroke-linejoin="round". Shapes may use light fills (#e0dcd0, #c9c4b6). Use amber #d9902f sparingly (camera-movement arrow, key prop).
- Simple readable shapes only: people as circle head + rounded torso + line limbs; objects as basic shapes; horizon/ground lines; light hatching allowed. Max about 60 elements.
- No text, no <image>, no <foreignObject>, no scripts, no external references, no filters.
- Respect the shot size (ECU = a detail filling the frame; WS/EWS = small figures in a large environment), the camera angle (high / low / dutch / bird's eye) and rule-of-thirds composition.
- If the camera movement is not Static, add a dashed amber arrow showing its direction.
Return only the SVG.`

function sketchUser(p: Pick<Project, 'aspect' | 'logline'>, s: Shot): string {
  return [
    `Frame ratio: ${p.aspect}.`,
    `Shot ${shotLabel(s)}: size ${s.size}, angle ${s.angle}, movement ${s.movement}, lens ${s.lens || 'n/a'}.`,
    s.sketchBrief ? `Composition brief: ${s.sketchBrief}` : '',
    s.notes ? `Action / blocking: ${s.notes}` : '',
    s.lighting ? `Lighting / mood: ${s.lighting}` : '',
    p.logline ? `Overall style: ${p.logline}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

// ---------- SVG aman ----------
export function prepareSvg(raw: unknown, H: number): string {
  if (typeof raw !== 'string') throw new AiError('Sketsa AI tidak valid.')
  const m = raw.match(/<svg[\s\S]*<\/svg>/i)
  if (!m) throw new AiError('Sketsa AI tidak berisi SVG.')
  let svg = m[0]
  if (svg.length > 90_000) throw new AiError('Sketsa AI terlalu besar.')
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/(xlink:href|href)\s*=\s*("|')\s*(?!#)[^"']*\2/gi, '')
  svg = svg.replace(/<svg\b([^>]*)>/i, (_m, attrs: string) => {
    const cleaned = attrs.replace(/\s(viewBox|width|height|preserveAspectRatio|xmlns)\s*=\s*("[^"]*"|'[^']*')/gi, '')
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 ${H}" preserveAspectRatio="xMidYMid slice"${cleaned}>`
  })
  return svg
}

export function svgToDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg)
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return 'data:image/svg+xml;base64,' + btoa(bin)
}

// ---------- API publik ----------
/** Menggambar sketsa satu shot. Mengembalikan data URL SVG. */
export async function drawSketch(ai: AiSettings, project: Pick<Project, 'aspect' | 'logline'>, shot: Shot): Promise<string> {
  const H = Math.round(1000 / ratioOf(project.aspect))
  const out = await callClaude(ai, { system: sketchSystem(H), user: sketchUser(project, shot), tool: SKETCH_TOOL, maxTokens: 4000 })
  return svgToDataUrl(prepareSvg(out?.svg, H))
}

export async function generateMusicPlan(ai: AiSettings, project: Project): Promise<MusicPlan> {
  const byScene = new Map<string, { sec: number; notes: string[] }>()
  for (const s of project.shots) {
    const e = byScene.get(s.scene) ?? { sec: 0, notes: [] }
    e.sec += s.duration
    if (s.notes) e.notes.push(s.notes)
    byScene.set(s.scene, e)
  }
  const scenes = [...byScene.entries()].map(([sc, e]) => `Scene ${sc} (${Math.round(e.sec)} dtk): ${e.notes.join(' ').slice(0, 300)}`).join('\n')
  const out = await callClaude(ai, {
    system:
      'Kamu adalah komposer dan music supervisor film. Buat rencana musik untuk video berdasarkan cerita dan scene. Tulis arahan dalam Bahasa Indonesia, tetapi field "prompt" dalam bahasa Inggris untuk generator musik AI (tanpa nama artis). Jawab HANYA lewat tool plan_music.',
    user: [project.logline && `Ringkasan: ${project.logline}`, project.story && `Cerita:\n${project.story.slice(0, 4000)}`, `Scene:\n${scenes}`].filter(Boolean).join('\n\n'),
    tool: MUSIC_TOOL,
    maxTokens: 4000,
  })
  const plan = normalizeMusic(out)
  if (!plan) throw new AiError('Rencana musik dari AI tidak valid.')
  return plan
}

/** Cerita -> proyek lengkap. Sketsa dibuat paralel (3 sekaligus); `signal` membatalkan sisa sketsa dan mengembalikan hasil sebagian. */
export async function generateStoryboard(
  input: StoryInput,
  ai: AiSettings,
  onProgress: (p: Progress) => void,
  signal?: AbortSignal,
): Promise<{ project: Project; failed: number }> {
  onProgress({ phase: 'shots', done: 0, total: 1, message: 'Menyusun cerita menjadi daftar shot dan rencana musik…' })
  const raw = await callClaude(ai, { system: STORY_SYSTEM, user: storyUser(input), tool: STORYBOARD_TOOL, maxTokens: 12000 })
  if (signal?.aborted) throw new AiError('Dibatalkan.')
  if (!raw || !Array.isArray(raw.shots) || raw.shots.length === 0) throw new AiError('AI tidak menghasilkan shot. Coba perjelas ceritanya.')

  const project = withNumbers(
    normalizeProject(
      {
        name: input.title.trim() || (typeof raw.title === 'string' && raw.title) || 'Storyboard Baru',
        aspect: input.aspect,
        fps: input.fps,
        defaultLens: raw.defaultLens,
        story: input.story,
        logline: raw.logline,
        music: raw.music,
        shots: raw.shots.slice(0, 40),
      },
      true,
    ),
  )

  const total = project.shots.length
  let done = 0
  let next = 0
  let failed = 0
  let fatal = null as AiError | null
  onProgress({ phase: 'sketch', done: 0, total, message: `Menggambar sketsa 0/${total}…` })

  const worker = async () => {
    while (!signal?.aborted && !fatal) {
      const i = next++
      if (i >= total) return
      try {
        const image = await drawSketch(ai, project, project.shots[i])
        project.shots[i] = { ...project.shots[i], image }
      } catch (e) {
        if (e instanceof AiError && e.fatal) fatal = e
        failed++
      }
      done++
      onProgress({ phase: 'sketch', done, total, message: `Menggambar sketsa ${done}/${total}…` })
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, total) }, worker))
  if (fatal) throw fatal
  return { project, failed: signal?.aborted ? Math.max(failed, total - done) : failed }
}
