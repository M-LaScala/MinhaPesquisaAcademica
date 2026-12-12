import { useEffect, type ReactNode } from 'react'
import { useStore, type Area } from './store'
import { DialogHost, Icon, Placeholder, SaveIndicator, Toast } from './components/common'
import { ReviewView } from './views/ReviewView'
import { LibraryView } from './views/LibraryView'
import { ProjectsView } from './views/ProjectsView'
import { SettingsView } from './views/SettingsView'

const NAV: { id: Area; label: string; icon: string; stage?: string }[] = [
  { id: 'projects', label: 'Projetos', icon: 'projects' },
  { id: 'library', label: 'Biblioteca', icon: 'library' },
  { id: 'reader', label: 'Leitura', icon: 'reader', stage: 'etapa 2' },
  { id: 'review', label: 'Revisão de literatura', icon: 'review' },
  { id: 'themes', label: 'Trechos por tema', icon: 'themes', stage: 'etapa 3' },
  { id: 'drafts', label: 'Rascunhos', icon: 'drafts', stage: 'etapa 4' }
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

  useEffect(() => {
    void init()
  }, [init])

  const needsProject = area !== 'projects'
  let content: ReactNode
  if (loadError) content = <div className="placeholder"><h1>Não foi possível abrir os dados</h1><p>{loadError}</p></div>
  else if (needsProject && !data) content = <ProjectsView />
  else if (area === 'projects') content = <ProjectsView />
  else if (area === 'library') content = <LibraryView />
  else if (area === 'review') content = <ReviewView />
  else if (area === 'settings') content = <SettingsView />
  else if (area === 'reader')
    content = (
      <Placeholder
        title="Leitura"
        stage="etapa 2"
        items={[
          'Abrir PDFs, navegar pelas páginas, zoom e retomar onde parou',
          'Selecionar um trecho e escolher a categoria numa barra com cores e nomes',
          'O trecho entra automaticamente na tabela, ligado à página e à posição',
          'Destaque comum (só visual), corrigir categoria e voltar à passagem a partir da tabela'
        ]}
      />
    )
  else if (area === 'themes')
    content = (
      <Placeholder
        title="Trechos por tema"
        stage="etapa 3"
        items={[
          'Reunir as passagens de várias fontes de uma categoria',
          'Ver comentários, sínteses e análises lado a lado',
          'Abrir o PDF na passagem correspondente',
          'Filtros por autoria, ano, objetivo e respostas Sim/Não'
        ]}
      />
    )
  else
    content = (
      <Placeholder
        title="Rascunhos"
        stage="etapa 4"
        items={[
          'Vários rascunhos por projeto, com salvamento automático',
          'Arial/Times, tamanhos, espaçamento, alinhamento, cores e tabelas',
          'Inserir trechos com a identificação da origem',
          'Exportar para Word (.docx) e PDF'
        ]}
      />
    )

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
            {n.stage && <span className="soon">{n.stage}</span>}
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
          <SaveIndicator />
        </header>
        <main className="content">{content}</main>
      </div>
      <DialogHost />
      <Toast />
    </div>
  )
}
