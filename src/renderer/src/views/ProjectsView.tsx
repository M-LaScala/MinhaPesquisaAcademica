import { useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { Icon } from '../components/common'

export function ProjectsView(): ReactNode {
  const projects = useStore((s) => s.projects)
  const projectId = useStore((s) => s.projectId)
  const selectProject = useStore((s) => s.selectProject)
  const refreshProjects = useStore((s) => s.refreshProjects)
  const persist = useStore((s) => s.persist)
  const confirm = useStore((s) => s.confirm)
  const setArea = useStore((s) => s.setArea)
  const showToast = useStore((s) => s.showToast)
  const [name, setName] = useState('')
  const [withSample, setWithSample] = useState(false)
  const [renaming, setRenaming] = useState<string | null>(null)

  const create = async (): Promise<void> => {
    if (!name.trim()) return
    let id: string | null = null
    await persist(async () => {
      id = (await window.api.createProject(name, withSample)).id
    })
    await refreshProjects()
    if (id) {
      await selectProject(id)
      setName('')
      setArea('settings')
      showToast('Projeto criado. Revise as categorias, campos e objetivos.')
    }
  }

  const remove = async (id: string, pname: string): Promise<void> => {
    const ok = await confirm({
      title: 'Excluir projeto',
      message: `O projeto “${pname}” vai para a lixeira com todas as fontes, trechos e configurações. Você pode restaurá-lo em Configurações → Lixeira.`,
      confirmLabel: 'Mover para a lixeira',
      danger: true
    })
    if (!ok) return
    await persist(() => window.api.deleteProject(id))
    await refreshProjects()
    const rest = useStore.getState().projects
    if (id === projectId) {
      if (rest[0]) await selectProject(rest[0].id)
      else useStore.setState({ projectId: null, data: null })
    }
  }

  return (
    <div className="page narrow">
      <div className="view-head">
        <div className="view-title">
          <Icon name="projects" size={18} />
          <h1>Projetos</h1>
        </div>
      </div>
      <p className="muted small page-hint">
        Cada projeto tem as próprias fontes, categorias, campos, objetivos e rascunhos.
      </p>
      <div className="project-list">
        {projects.map((p) => (
          <div key={p.id} className={`project-card ${p.id === projectId ? 'current' : ''}`}>
            {renaming === p.id ? (
              <input
                className="form-input"
                defaultValue={p.name}
                autoFocus
                onBlur={async (e) => {
                  const v = e.target.value
                  setRenaming(null)
                  if (v !== p.name) {
                    await persist(() => window.api.renameProject(p.id, v))
                    await refreshProjects()
                    if (p.id === projectId) await selectProject(p.id)
                  }
                }}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
            ) : (
              <div className="project-name">
                <strong>{p.name}</strong>
                <span className="muted small">Atualizado em {new Date(p.updated_at).toLocaleString('pt-BR')}</span>
              </div>
            )}
            <div className="row-actions">
              {p.id === projectId ? (
                <span className="tag">aberto</span>
              ) : (
                <button className="btn small primary" onClick={() => void selectProject(p.id).then(() => setArea('review'))}>
                  Abrir
                </button>
              )}
              <button className="btn small" onClick={() => setRenaming(p.id)}>
                Renomear
              </button>
              <button className="icon-btn" onClick={() => void remove(p.id, p.name)} title="Excluir projeto">
                <Icon name="trash" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="card pad">
        <h2>Novo projeto</h2>
        <p className="muted small">
          O projeto começa com a configuração inicial (13 categorias, campos gerais, status de leitura, objetivos 1–4 e paleta
          de 20 cores). Tudo é editável depois.
        </p>
        <div className="form-row">
          <input
            className="form-input"
            placeholder="Nome do projeto (ex.: Revisão de literatura — IA e equilíbrio de poder)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void create()}
          />
          <button className="btn primary" disabled={!name.trim()} onClick={() => void create()}>
            Criar projeto
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={withSample} onChange={(e) => setWithSample(e.target.checked)} /> Incluir fontes
          fictícias de exemplo
        </label>
      </div>
    </div>
  )
}
