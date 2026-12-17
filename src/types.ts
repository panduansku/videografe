export type AspectRatio = '16:9' | '9:16' | '2.39:1' | '4:3' | '1:1'
export type ShotSize = 'ECU' | 'CU' | 'MCU' | 'MS' | 'MLS' | 'WS' | 'EWS'
export type ShotStatus = 'planned' | 'shot' | 'pick' | 'reshoot'
export type Tool = 'pen' | 'line' | 'arrow'
export type PrintLayout = 'portrait-2' | 'landscape-3' | 'landscape-2'

/** Koordinat dinormalisasi 0..1 relatif terhadap frame, sehingga aman saat aspect ratio berubah. */
export interface MusicCue {
  scene: string
  mood: string
  energy: number // 1-5
  bpm: number
  instruments: string
  notes: string
}

export interface MusicPlan {
  brief: string
  mood: string
  bpm: number
  key: string
  mode: 'major' | 'minor'
  instruments: string
  structure: string
  prompt: string // prompt siap tempel ke generator musik AI (Suno/Udio)
  cues: MusicCue[]
}

export interface Stroke {
  id: string
  tool: Tool
  color: string
  width: number // satuan viewBox 1000px lebar
  pts: [number, number][]
}

export interface Shot {
  id: string
  scene: string
  shot: string
  size: ShotSize
  angle: string
  movement: string
  lens: string
  lighting: string
  audio: string
  notes: string
  duration: number // detik
  status: ShotStatus
  sketchBrief: string // arahan komposisi untuk sketsa AI
  image: string | null // data URL (sudah dikompres)
  fit: 'cover' | 'contain'
  strokes: Stroke[]
}

export interface Project {
  id: string
  name: string
  aspect: AspectRatio
  fps: number
  defaultLens: string
  autoNumber: boolean
  story: string
  logline: string
  music: MusicPlan | null
  createdAt: number
  updatedAt: number
  shots: Shot[]
}

export interface Persisted {
  version: 1
  projects: Project[]
  activeId: string
  cardSize: number
  printLayout: PrintLayout
  ai?: { apiKey: string; model: string }
}
