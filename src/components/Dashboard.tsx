import { useStore } from '../store'
import { fmtDuration, projectStats, TEMPLATES } from '../lib/project'
import { importJson } from '../lib/io'
import { Icon } from './Icon'
import { MenuItem, Popover } from './Popover'

export function Dashboard() {
  const projects = useStore((s) => s.projects)
  const st = useStore.getState
  const sorted = [...projects].sort((a, b) => b.updatedAt - a.updatedAt)

  const doImport = async () => {
    try {
      const p = await importJson()
      if (p) {
        st().addImportedProject(p)
        st().notify(`Proyek "${p.name}" diimpor.`)
      }
    } catch (e) {
      st().notify(e instanceof Error ? e.message : 'Gagal mengimpor.')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 flex-wrap items-center gap-2 border-b border-line bg-panel px-3 lg:gap-3 lg:px-5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-[#1a1407]">
            <Icon name="film" size={16} />
          </div>
          <span className="text-[15px] font-bold tracking-tight">
            Shot<span className="text-accent">Flow</span>
          </span>
        </div>
        <div className="flex-1" />
        <button className="btn !px-2" aria-label="Pengaturan AI" title="Pengaturan AI" onClick={() => st().setDialog('key')}>
          <Icon name="spark" size={15} />
        </button>
        <button className="btn" onClick={doImport} aria-label="Impor JSON">
          <Icon name="upload" size={15} /> <span className="hidden sm:inline">Impor</span>
        </button>
        <Popover
          align="right"
          width="w-72"
          trigger={() => (
            <button className="btn" aria-label="Proyek baru">
              <Icon name="plus" size={15} /> <span className="hidden sm:inline">Proyek baru</span> <Icon name="chevron" size={14} />
            </button>
          )}
        >
          {(close) => (
            <>
              {TEMPLATES.map((t) => (
                <MenuItem
                  key={t.key}
                  onClick={() => {
                    st().newProject(t.key)
                    close()
                  }}
                >
                  <Icon name="plus" size={14} /> {t.label}
                </MenuItem>
              ))}
            </>
          )}
        </Popover>
        <button className="btn btn-primary" onClick={() => st().setDialog('story')}>
          <Icon name="spark" size={15} /> Buat dari cerita
        </button>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto p-5 lg:p-8">
        <div className="mx-auto max-w-6xl">
          <div className="mb-6">
            <h1 className="text-[22px] font-bold tracking-tight">Dashboard</h1>
            <p className="mt-1 text-[13px] text-mute">Tulis cerita, biarkan ShotFlow menyusun shot, sketsa, dan rencana musik — lalu rapikan sendiri di editor.</p>
          </div>

          {sorted.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-line py-16 text-center">
              <Icon name="film" size={30} />
              <p className="text-[14px]">Belum ada proyek.</p>
              <button className="btn btn-primary" onClick={() => st().setDialog('story')}>
                <Icon name="spark" size={15} /> Buat dari cerita
              </button>
            </div>
          ) : (
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
              {sorted.map((p) => {
                const stats = projectStats(p)
                const cover = p.shots.find((s) => s.image)?.image
                return (
                  <div
                    key={p.id}
                    data-testid="project-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => st().openProject(p.id)}
                    onKeyDown={(e) => e.key === 'Enter' && st().openProject(p.id)}
                    className="group cursor-pointer overflow-hidden rounded-xl border border-line bg-panel transition-colors hover:border-accent/60"
                  >
                    <div className="relative flex h-40 items-center justify-center overflow-hidden bg-[#101215]">
                      {cover ? <img src={cover} alt="" draggable={false} className="h-full w-full object-cover" /> : <Icon name="film" size={28} className="text-mute/50" />}
                      {p.music && <span className="absolute left-2 top-2 rounded bg-black/65 px-1.5 py-0.5 text-accent2"><Icon name="music" size={12} /></span>}
                      <div className="absolute right-1.5 top-1.5 flex gap-0.5 rounded-md bg-black/70 p-0.5">
                        <button
                          className="btn-icon !h-7 !w-7"
                          title="Duplikat"
                          aria-label="Duplikat proyek"
                          onClick={(e) => {
                            e.stopPropagation()
                            st().duplicateProject(p.id)
                          }}
                        >
                          <Icon name="copy" size={14} />
                        </button>
                        <button
                          className="btn-icon !h-7 !w-7 hover:!text-red-400"
                          title="Hapus"
                          aria-label="Hapus proyek"
                          onClick={(e) => {
                            e.stopPropagation()
                            if (window.confirm(`Hapus proyek "${p.name}" beserta semua shot-nya?`)) st().removeProject(p.id)
                          }}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1.5 p-3">
                      <div className="truncate text-[14px] font-semibold">{p.name}</div>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="chip chip-accent">{stats.shots} shot</span>
                        <span className="chip chip-cyan">{fmtDuration(stats.duration)}</span>
                        <span className="chip chip-mute">{p.aspect}</span>
                        <span className="chip chip-mute">{p.fps}fps</span>
                      </div>
                      <div className="text-[11px] text-mute">Diperbarui {new Date(p.updatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
