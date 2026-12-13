import { useEffect, type ReactNode } from 'react'
import { useStore, type Area } from './store'
import { DialogHost, Icon, SaveIndicator, Toast } from './components/common'
import { ProjectsView } from './views/ProjectsView'
import { SettingsView } from './views/SettingsView'
import { LayoutPicker, Workspace } from './components/Workspace'
import { PdfSearchButton } from './components/PdfSearch'

const NAV: { id: Area; label: string; icon: string }[] = [
  { id: 'projects', label: 'Projetos', icon: 'projects' },
  { id: 'library', label: 'Biblioteca', icon: 'library' },
  { id: 'reader', label: 'Leitura', icon: 'reader' },
  { id: 'review', label: 'Revisão de literatura', icon: 'review' },
  { id: 'themes', label: 'Trechos por tema', icon: 'themes' },
  { id: 'drafts', label: 'Rascunhos', icon: 'drafts' }
]

export function App(): ReactNode {
  const init = useStore((s) => s.init)
  const area = useStore((s) => s.area)
  const setArea = useStore((s) => s.setArea)
  const projects = useStore((s) => s.projects)
  const projectId = useStore((s) => s.projectId)
  const data = useStore((s) => s.data)
  const selectProject = useStore((s) => s.selectProject)
  const loadError = useStore((s) => s.loadError)
  const page = useStore((s) => s.page)
  const multi = useStore((s) => s.workspace.layout !== 'single')

  useEffect(() => {
    void init()
  }, [init])

  // A área de trabalho fica sempre montada (por baixo de Projetos/Configurações) para não perder posição nem texto.
  let overlay: ReactNode = null
  if (loadError) overlay = <div className="placeholder"><h1>Não foi possível abrir os dados</h1><p>{loadError}</p></div>
  else if (page === 'projects' || !data) overlay = <ProjectsView />
  else if (page === 'settings') overlay = <SettingsView />

  return (
    <div className="app">
      <nav className="sidebar" aria-label="Áreas">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="library" size={18} />
          </span>
          Minha Pesquisa
        </div>
        {NAV.map((n) => (
          <button key={n.id} className={`nav-item ${area === n.id ? 'active' : ''}`} onClick={() => setArea(n.id)}>
            <Icon name={n.icon} size={18} />
            <span>{n.label}</span>
          </button>
        ))}
        <div className="nav-sep" />
        <button className={`nav-item ${area === 'settings' ? 'active' : ''}`} onClick={() => setArea('settings')}>
          <Icon name="settings" size={18} />
          <span>Configurações</span>
        </button>
      </nav>
      <div className="main">
        <header className="topbar">
          <label className="project-select">
            <span className="muted">Projeto:</span>
            <select value={projectId ?? ''} onChange={(e) => e.target.value && void selectProject(e.target.value)}>
              {!projectId && <option value="">— escolha —</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <span className="spacer" />
          {data && <PdfSearchButton />}
          {data && <LayoutPicker />}
          <SaveIndicator />
        </header>
        <main className={`content ${multi && !overlay ? 'multi' : ''}`}>
          {overlay}
          {data && !loadError && <div className={`ws-host ${overlay ? 'hidden' : ''}`}><Workspace /></div>}
        </main>
      </div>
      <DialogHost />
      <Toast />
    </div>
  )
}
