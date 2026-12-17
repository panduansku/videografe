import { create } from 'zustand'
import type { AspectRatio, MusicPlan, Persisted, PrintLayout, Project, Shot } from './types'
import { DEFAULT_MODEL } from './constants'
import { isCompact } from './lib/useMedia'
import { blankShot, createFromTemplate, createSampleProject, normalizeProject, uid, withNumbers } from './lib/project'

type ProjectMeta = Partial<Pick<Project, 'name' | 'aspect' | 'fps' | 'defaultLens' | 'autoNumber'>>
type Dialog = 'story' | 'key' | null

interface State {
  ready: boolean
  view: 'dashboard' | 'editor'
  projects: Project[]
  activeId: string
  selectedId: string | null
  cardSize: number
  printLayout: PrintLayout
  ai: { apiKey: string; model: string }
  toast: string | null
  saveState: 'saved' | 'dirty'
  sketchId: string | null
  inspectorOpen: boolean
  dialog: Dialog
  musicOpen: boolean

  hydrate: (d: Persisted | null) => void
  notify: (msg: string) => void
  setView: (v: 'dashboard' | 'editor') => void
  setCardSize: (n: number) => void
  setPrintLayout: (l: PrintLayout) => void
  setAi: (patch: Partial<{ apiKey: string; model: string }>) => void
  setDialog: (d: Dialog) => void
  setMusicOpen: (b: boolean) => void
  select: (id: string | null) => void
  setSketch: (id: string | null) => void
  setInspector: (open: boolean) => void

  openProject: (id: string) => void
  newProject: (template?: string) => void
  switchProject: (id: string) => void
  updateProject: (patch: ProjectMeta) => void
  setProjectMusic: (m: MusicPlan | null) => void
  duplicateProject: (id?: string) => void
  deleteProject: () => void
  removeProject: (id: string) => void
  addImportedProject: (p: Project) => void

  addShot: (afterId?: string | null) => string
  updateShot: (id: string, patch: Partial<Shot>) => void
  duplicateShot: (id: string) => void
  deleteShot: (id: string) => void
  moveShot: (dragId: string, targetId: string, after: boolean) => void
  moveShotBy: (id: string, delta: number) => void
}

let toastTimer: number | undefined

export const useStore = create<State>()((set, get) => {
  const patchActive = (fn: (p: Project) => Project) =>
    set((s) => ({
      projects: s.projects.map((p) => (p.id === s.activeId ? { ...fn(p), updatedAt: Date.now() } : p)),
    }))

  const activeOf = (s: State) => s.projects.find((p) => p.id === s.activeId)!

  return {
    ready: false,
    view: 'dashboard',
    projects: [],
    activeId: '',
    selectedId: null,
    cardSize: 280,
    printLayout: 'portrait-2',
    ai: { apiKey: '', model: DEFAULT_MODEL },
    toast: null,
    saveState: 'saved',
    sketchId: null,
    inspectorOpen: false,
    dialog: null,
    musicOpen: false,

    hydrate: (d) => {
      const projects = d ? (d.projects ?? []).map((p) => normalizeProject(p, false)) : [createSampleProject()]
      const activeId = projects.some((p) => p.id === d?.activeId) ? (d!.activeId as string) : (projects[0]?.id ?? '')
      const active = projects.find((p) => p.id === activeId)
      set({
        ready: true,
        view: 'dashboard',
        projects,
        activeId,
        selectedId: active?.shots[0]?.id ?? null,
        cardSize: typeof d?.cardSize === 'number' ? Math.min(460, Math.max(200, d.cardSize)) : 280,
        printLayout: d?.printLayout === 'landscape-3' || d?.printLayout === 'landscape-2' ? d.printLayout : 'portrait-2',
        ai: {
          apiKey: typeof d?.ai?.apiKey === 'string' ? d.ai.apiKey : '',
          model: typeof d?.ai?.model === 'string' && d.ai.model ? d.ai.model : DEFAULT_MODEL,
        },
      })
    },

    notify: (msg) => {
      set({ toast: msg })
      window.clearTimeout(toastTimer)
      toastTimer = window.setTimeout(() => set({ toast: null }), 3200)
    },

    setView: (v) => set({ view: v, sketchId: null, musicOpen: false, inspectorOpen: false }),
    setCardSize: (n) => set({ cardSize: n }),
    setPrintLayout: (l) => set({ printLayout: l }),
    setAi: (patch) => set((s) => ({ ai: { ...s.ai, ...patch } })),
    setDialog: (d) => set({ dialog: d }),
    setMusicOpen: (b) => set({ musicOpen: b }),
    // Di layar ringkas (iPad) memilih shot langsung membuka panel inspector.
    select: (id) => set({ selectedId: id, inspectorOpen: id !== null && isCompact() }),
    setSketch: (id) => set({ sketchId: id }),
    setInspector: (open) => set({ inspectorOpen: open }),

    // ---------- proyek ----------
    openProject: (id) => {
      const p = get().projects.find((x) => x.id === id)
      if (p) set({ activeId: id, selectedId: p.shots[0]?.id ?? null, sketchId: null, inspectorOpen: false, musicOpen: false, view: 'editor' })
    },

    newProject: (template = 'blank') => {
      const p = createFromTemplate(template)
      set((s) => ({ projects: [...s.projects, p], activeId: p.id, selectedId: p.shots[0]?.id ?? null, view: 'editor', inspectorOpen: false }))
    },

    switchProject: (id) => {
      const p = get().projects.find((x) => x.id === id)
      if (p) set({ activeId: id, selectedId: p.shots[0]?.id ?? null, sketchId: null, inspectorOpen: false })
    },

    updateProject: (patch) =>
      patchActive((p) => {
        const next = { ...p, ...patch }
        return patch.autoNumber ? withNumbers(next) : next
      }),

    setProjectMusic: (m) => patchActive((p) => ({ ...p, music: m })),

    duplicateProject: (id) => {
      const s0 = get()
      const src = s0.projects.find((p) => p.id === (id ?? s0.activeId))
      if (!src) return
      const copy = normalizeProject(JSON.parse(JSON.stringify(src)), true)
      copy.name = `${src.name} (salinan)`
      set((s) =>
        id
          ? { projects: [...s.projects, copy] }
          : { projects: [...s.projects, copy], activeId: copy.id, selectedId: copy.shots[0]?.id ?? null },
      )
    },

    removeProject: (id) =>
      set((s) => {
        const rest = s.projects.filter((p) => p.id !== id)
        const wasActive = s.activeId === id
        const activeId = wasActive ? (rest[0]?.id ?? '') : s.activeId
        const a = rest.find((p) => p.id === activeId)
        return {
          projects: rest,
          activeId,
          selectedId: wasActive ? (a?.shots[0]?.id ?? null) : s.selectedId,
          sketchId: null,
          inspectorOpen: false,
        }
      }),

    deleteProject: () => {
      get().removeProject(get().activeId)
      set({ view: 'dashboard', musicOpen: false })
    },

    addImportedProject: (p) =>
      set((s) => ({ projects: [...s.projects, p], activeId: p.id, selectedId: p.shots[0]?.id ?? null, view: 'editor', inspectorOpen: false })),

    // ---------- shot ----------
    addShot: (afterId) => {
      let newId = ''
      patchActive((p) => {
        const idx = afterId ? p.shots.findIndex((s) => s.id === afterId) : p.shots.length - 1
        const shot = blankShot(p, p.shots[idx])
        newId = shot.id
        const shots = [...p.shots]
        shots.splice(idx + 1, 0, shot)
        return withNumbers({ ...p, shots })
      })
      set({ selectedId: newId, inspectorOpen: isCompact() })
      return newId
    },

    updateShot: (id, patch) =>
      patchActive((p) => {
        const next = { ...p, shots: p.shots.map((s) => (s.id === id ? { ...s, ...patch } : s)) }
        return patch.scene !== undefined ? withNumbers(next) : next
      }),

    duplicateShot: (id) => {
      let newId = ''
      patchActive((p) => {
        const idx = p.shots.findIndex((s) => s.id === id)
        if (idx < 0) return p
        const src = p.shots[idx]
        const copy: Shot = { ...src, id: uid(), strokes: src.strokes.map((st) => ({ ...st, id: uid() })) }
        newId = copy.id
        const shots = [...p.shots]
        shots.splice(idx + 1, 0, copy)
        return withNumbers({ ...p, shots })
      })
      if (newId) set({ selectedId: newId })
    },

    deleteShot: (id) => {
      const before = activeOf(get())
      const idx = before.shots.findIndex((s) => s.id === id)
      if (idx < 0) return
      patchActive((p) => withNumbers({ ...p, shots: p.shots.filter((s) => s.id !== id) }))
      const after = activeOf(get()).shots
      const wasSelected = get().selectedId === id
      if (wasSelected) set({ selectedId: after[Math.min(idx, after.length - 1)]?.id ?? null })
    },

    moveShotBy: (id, delta) =>
      patchActive((p) => {
        const i = p.shots.findIndex((s) => s.id === id)
        const j = i + delta
        if (i < 0 || j < 0 || j >= p.shots.length) return p
        const shots = [...p.shots]
        ;[shots[i], shots[j]] = [shots[j], shots[i]]
        return withNumbers({ ...p, shots })
      }),

    moveShot: (dragId, targetId, after) =>
      patchActive((p) => {
        if (dragId === targetId) return p
        const moving = p.shots.find((s) => s.id === dragId)
        if (!moving) return p
        const shots = p.shots.filter((s) => s.id !== dragId)
        let idx = shots.findIndex((s) => s.id === targetId)
        if (idx < 0) return p
        if (after) idx++
        shots.splice(idx, 0, moving)
        return withNumbers({ ...p, shots })
      }),
  }
})

export const useActive = (): Project => useStore((s) => s.projects.find((p) => p.id === s.activeId) as Project)

export type { AspectRatio }
