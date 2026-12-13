import { ABNT_LABEL, REF_TYPES } from '@shared/abnt'
import { useEffect, useState, type ReactNode } from 'react'
import { BIBLIO_ROLES, FIELD_TYPE_LABELS, type Category, type DataInfo, type FieldDef, type FieldType, type TrashItem } from '@shared/types'
import { useStore } from '../store'
import { Icon, Modal } from '../components/common'
import { cleanError, optionsFor } from '../util'

type Tab = 'categories' | 'fields' | 'menus' | 'colors' | 'data' | 'trash'

const TABS: { id: Tab; label: string }[] = [
  { id: 'categories', label: 'Categorias' },
  { id: 'fields', label: 'Campos' },
  { id: 'menus', label: 'Menus e objetivos' },
  { id: 'colors', label: 'Cores' },
  { id: 'data', label: 'Dados e backup' },
  { id: 'trash', label: 'Lixeira' }
]

/** Executa uma alteração de estrutura e recarrega o projeto. */
function useStructural(): (op: () => Promise<unknown>) => Promise<boolean> {
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  return async (op) => {
    const ok = await persist(op)
    await reload()
    return ok
  }
}

export function SettingsView(): ReactNode {
  const [tab, setTab] = useState<Tab>('categories')
  const data = useStore((s) => s.data)!
  return (
    <div className="page">
      <div className="view-head">
        <div className="view-title">
          <Icon name="settings" size={18} />
          <h1>Configurações do projeto</h1>
          <span className="muted small">{data.project.name}</span>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'tab active' : 'tab'} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'categories' && <CategoriesTab />}
      {tab === 'fields' && <FieldsTab />}
      {tab === 'menus' && <MenusTab />}
      {tab === 'colors' && <ColorsTab />}
      {tab === 'data' && <DataTab />}
      {tab === 'trash' && <TrashTab />}
    </div>
  )
}

// ------------------------------------------------------------------ Categorias

function ColorPicker(props: { value: string | null; onChange: (id: string) => void }): ReactNode {
  const data = useStore((s) => s.data)!
  const [open, setOpen] = useState(false)
  const current = data.colors.find((c) => c.id === props.value)
  return (
    <div className="color-picker">
      <button className="swatch-btn" onClick={() => setOpen((o) => !o)} title={current?.name ?? 'Escolher cor'}>
        <span className="swatch big" style={{ background: current?.hex ?? '#fff' }} />
        <span className="small">{current?.name ?? 'Sem cor'}</span>
        <Icon name="chevronDown" size={12} />
      </button>
      {open && (
        <div className="popover palette" onMouseLeave={() => setOpen(false)}>
          {data.colors.map((c) => (
            <button
              key={c.id}
              className={`palette-item ${c.id === props.value ? 'selected' : ''}`}
              onClick={() => {
                props.onChange(c.id)
                setOpen(false)
              }}
            >
              <span className="swatch big" style={{ background: c.hex }} />
              {c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function CategoriesTab(): ReactNode {
  const data = useStore((s) => s.data)!
  const updateCategory = useStore((s) => s.updateCategory)
  const structural = useStructural()
  const [deleting, setDeleting] = useState<{ cat: Category; count: number } | null>(null)
  const [newName, setNewName] = useState('')

  const colorUse = new Map<string, number>()
  for (const c of data.categories) if (c.color_id) colorUse.set(c.color_id, (colorUse.get(c.color_id) ?? 0) + 1)
  const freeColor = data.colors.find((c) => !colorUse.has(c.id))?.id ?? data.colors[0]?.id ?? null

  return (
    <div className="card pad">
      <p className="muted small">
        Cada categoria gera um conjunto de 5 colunas na tabela (trecho, comentários, síntese, nota entre fontes, objetivo). A
        cor é a do destaque no leitor. Renomear ou trocar a cor mantém todos os trechos ligados.
      </p>
      <div className="settings-list">
        {data.categories.map((c, i) => (
          <div key={c.id} className="settings-row">
            <div className="order-btns">
              <button className="icon-btn" disabled={i === 0} onClick={() => void structural(() => window.api.moveCategory(c.id, -1))} aria-label="Subir">
                <Icon name="up" size={14} />
              </button>
              <button
                className="icon-btn"
                disabled={i === data.categories.length - 1}
                onClick={() => void structural(() => window.api.moveCategory(c.id, 1))}
                aria-label="Descer"
              >
                <Icon name="down" size={14} />
              </button>
            </div>
            <ColorPicker value={c.color_id} onChange={(id) => updateCategory(c.id, { color_id: id })} />
            <input
              className="form-input grow"
              defaultValue={c.name}
              key={c.name}
              onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && updateCategory(c.id, { name: e.target.value.trim() })}
            />
            {c.color_id && (colorUse.get(c.color_id) ?? 0) > 1 && (
              <span className="warn-tag" title="Duas categorias com a mesma cor deixam o destaque ambíguo no leitor">
                <Icon name="alert" size={13} /> cor repetida
              </span>
            )}
            <label className="check">
              <input type="checkbox" checked={!c.hidden} onChange={(e) => updateCategory(c.id, { hidden: !e.target.checked })} /> Visível
            </label>
            <button
              className="icon-btn"
              title="Excluir categoria"
              onClick={async () => setDeleting({ cat: c, count: await window.api.countCategoryExcerpts(c.id) })}
            >
              <Icon name="trash" />
            </button>
          </div>
        ))}
      </div>
      <div className="form-row add-row">
        <input className="form-input" placeholder="Nova categoria" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button
          className="btn primary"
          disabled={!newName.trim()}
          onClick={async () => {
            await structural(() => window.api.createCategory(data.project.id, newName, freeColor))
            setNewName('')
          }}
        >
          <Icon name="plus" /> Adicionar categoria
        </button>
      </div>
      {deleting && <DeleteCategoryModal cat={deleting.cat} count={deleting.count} onClose={() => setDeleting(null)} />}
    </div>
  )
}

function DeleteCategoryModal(props: { cat: Category; count: number; onClose: () => void }): ReactNode {
  const data = useStore((s) => s.data)!
  const structural = useStructural()
  const showToast = useStore((s) => s.showToast)
  const others = data.categories.filter((c) => c.id !== props.cat.id)
  const [mode, setMode] = useState<'migrate' | 'trash'>(props.count > 0 && others.length > 0 ? 'migrate' : 'trash')
  const [target, setTarget] = useState(others[0]?.id ?? '')
  return (
    <Modal
      title={`Excluir “${props.cat.name}”`}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>
            Cancelar
          </button>
          <button
            className="btn danger"
            onClick={async () => {
              await structural(() => window.api.deleteCategory(props.cat.id, mode === 'migrate' ? target : null))
              props.onClose()
              showToast('Categoria movida para a lixeira.')
            }}
          >
            Excluir categoria
          </button>
        </>
      }
    >
      {props.count === 0 ? (
        <p>Esta categoria não tem trechos. Ela vai para a lixeira e pode ser restaurada.</p>
      ) : (
        <>
          <p>
            Esta categoria tem <strong>{props.count} trecho(s)</strong>. O que fazer com eles?
          </p>
          <label className="radio-row">
            <input type="radio" checked={mode === 'migrate'} onChange={() => setMode('migrate')} disabled={others.length === 0} />
            Mover os trechos (com comentários e análises) para:
            <select value={target} onChange={(e) => setTarget(e.target.value)} disabled={mode !== 'migrate'}>
              {others.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="radio-row">
            <input type="radio" checked={mode === 'trash'} onChange={() => setMode('trash')} />
            Mandar a categoria para a lixeira junto com a ligação dos trechos. Os trechos deixam de aparecer na tabela até você
            restaurar a categoria.
          </label>
        </>
      )}
    </Modal>
  )
}

// ------------------------------------------------------------------ Campos

function FieldsTab(): ReactNode {
  const data = useStore((s) => s.data)!
  const structural = useStructural()
  const confirm = useStore((s) => s.confirm)
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<FieldType>('text')
  const [newLevel, setNewLevel] = useState<'source' | 'excerpt'>('source')

  const changeType = async (f: FieldDef, type: FieldType): Promise<void> => {
    const n = await window.api.countFieldValues(f.id)
    if (n > 0) {
      const ok = await confirm({
        title: 'Mudar o tipo do campo',
        message: `“${f.name}” já tem conteúdo em ${n} registro(s). O conteúdo é mantido, mas pode aparecer de outro jeito no novo tipo. Continuar?`,
        confirmLabel: 'Mudar tipo'
      })
      if (!ok) return
    }
    await structural(() => window.api.updateField(f.id, { type }))
  }

  const remove = async (f: FieldDef): Promise<void> => {
    const n = await window.api.countFieldValues(f.id)
    const biblio = f.role && BIBLIO_ROLES.includes(f.role)
    const ok = await confirm({
      title: `Excluir “${f.name}”`,
      message:
        (n > 0 ? `O campo tem conteúdo em ${n} registro(s); nada é apagado: o campo vai para a lixeira com os dados. ` : 'O campo vai para a lixeira. ') +
        (biblio ? 'Atenção: este campo é usado para montar a referência ABNT; sem ele, a referência fica incompleta.' : ''),
      confirmLabel: 'Mover para a lixeira',
      danger: true
    })
    if (ok) await structural(() => window.api.deleteField(f.id))
  }

  const section = (level: 'source' | 'excerpt', title: string, hint: string): ReactNode => {
    const list = data.fields.filter((f) => f.level === level)
    return (
      <div className="card pad">
        <h2>{title}</h2>
        <p className="muted small">{hint}</p>
        <div className="settings-list">
          {list.map((f, i) => (
            <div className="settings-row" key={f.id}>
              <div className="order-btns">
                <button className="icon-btn" disabled={i === 0} onClick={() => void structural(() => window.api.moveField(f.id, -1))} aria-label="Subir">
                  <Icon name="up" size={14} />
                </button>
                <button
                  className="icon-btn"
                  disabled={i === list.length - 1}
                  onClick={() => void structural(() => window.api.moveField(f.id, 1))}
                  aria-label="Descer"
                >
                  <Icon name="down" size={14} />
                </button>
              </div>
              <input
                className="form-input grow"
                defaultValue={f.name}
                key={f.name}
                onBlur={(e) =>
                  e.target.value.trim() && e.target.value !== f.name && void structural(() => window.api.updateField(f.id, { name: e.target.value.trim() }))
                }
              />
              {f.role ? (
                <span className="tag subtle" title="Este campo tem uma função interna; renomear não interfere nela.">
                  {f.role === 'reference' ? 'calculado' : BIBLIO_ROLES.includes(f.role) ? 'usado na referência' : 'campo do sistema'}
                </span>
              ) : (
                <select className="form-select small" value={f.type} onChange={(e) => void changeType(f, e.target.value as FieldType)}>
                  {(Object.keys(FIELD_TYPE_LABELS) as FieldType[])
                    .filter((t) => t !== 'reference' && t !== 'authors')
                    .map((t) => (
                      <option key={t} value={t}>
                        {FIELD_TYPE_LABELS[t]}
                      </option>
                    ))}
                </select>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  checked={!f.hidden}
                  onChange={(e) => void structural(() => window.api.updateField(f.id, { hidden: !e.target.checked }))}
                />{' '}
                Na tabela
              </label>
              <button className="icon-btn" title="Excluir campo" onClick={() => void remove(f)} disabled={f.role === 'title'}>
                <Icon name="trash" />
              </button>
            </div>
          ))}
          {list.length === 0 && <p className="muted small">Nenhum campo extra.</p>}
        </div>
      </div>
    )
  }

  return (
    <>
      {section(
        'source',
        'Campos gerais da fonte',
        'Informações do artigo como um todo. Na tabela, aparecem uma vez por bloco, abrangendo todas as linhas de trechos.'
      )}
      {section(
        'excerpt',
        'Campos extras de cada trecho',
        'Os campos Comentários, Síntese, Nota de análise entre fontes e Objetivo já existem em toda categoria. Campos extras criados aqui aparecem ao lado deles, em cada categoria.'
      )}
      <div className="card pad">
        <h2>Novo campo</h2>
        <div className="form-row">
          <input className="form-input grow" placeholder="Nome do campo" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <select className="form-select" value={newLevel} onChange={(e) => setNewLevel(e.target.value as 'source' | 'excerpt')}>
            <option value="source">Informação geral da fonte</option>
            <option value="excerpt">Campo de cada trecho</option>
          </select>
          <select className="form-select" value={newType} onChange={(e) => setNewType(e.target.value as FieldType)}>
            {(Object.keys(FIELD_TYPE_LABELS) as FieldType[])
              .filter((t) => t !== 'reference' && t !== 'authors')
              .map((t) => (
                <option key={t} value={t}>
                  {FIELD_TYPE_LABELS[t]}
                </option>
              ))}
          </select>
          <button
            className="btn primary"
            disabled={!newName.trim()}
            onClick={async () => {
              await structural(() => window.api.createField(data.project.id, newLevel, newName, newType))
              setNewName('')
            }}
          >
            <Icon name="plus" /> Adicionar
          </button>
        </div>
        {newType === 'select' && <p className="muted small">Depois de criar, cadastre as opções em “Menus e objetivos”.</p>}
      </div>
    </>
  )
}

// ------------------------------------------------------------------ Menus

function OptionList(props: { listKey: string; title: string; hint?: string; refTypes?: boolean }): ReactNode {
  const data = useStore((s) => s.data)!
  const structural = useStructural()
  const confirm = useStore((s) => s.confirm)
  const [newName, setNewName] = useState('')
  const list = optionsFor(data, props.listKey)
  return (
    <div className="card pad">
      <h2>{props.title}</h2>
      {props.hint && <p className="muted small">{props.hint}</p>}
      <div className="settings-list">
        {list.map((o, i) => (
          <div className="settings-row" key={o.id}>
            <div className="order-btns">
              <button className="icon-btn" disabled={i === 0} onClick={() => void structural(() => window.api.moveOption(o.id, -1))} aria-label="Subir">
                <Icon name="up" size={14} />
              </button>
              <button
                className="icon-btn"
                disabled={i === list.length - 1}
                onClick={() => void structural(() => window.api.moveOption(o.id, 1))}
                aria-label="Descer"
              >
                <Icon name="down" size={14} />
              </button>
            </div>
            <input
              className="form-input grow"
              defaultValue={o.name}
              key={o.name}
              onBlur={(e) => e.target.value.trim() && e.target.value !== o.name && void structural(() => window.api.renameOption(o.id, e.target.value))}
            />
            {props.refTypes && (
              <select
                className="form-input ref-model"
                value={o.tkey ?? ''}
                title="Modelo de referência ABNT usado para este tipo"
                aria-label={`Modelo de referência de ${o.name}`}
                onChange={(e) => void structural(() => window.api.setOptionKey(o.id, e.target.value || null))}
              >
                <option value="">Sem modelo (referência genérica)</option>
                {REF_TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    Modelo: {t.label}
                  </option>
                ))}
              </select>
            )}
            <button
              className="icon-btn"
              title="Excluir opção"
              onClick={async () => {
                const n = await window.api.countOptionUses(o.id)
                const ok = await confirm({
                  title: `Excluir “${o.name}”`,
                  message:
                    n > 0
                      ? `Esta opção está em uso em ${n} registro(s). Ela vai para a lixeira e os registros continuam guardando a escolha; ao restaurar, tudo volta como estava.`
                      : 'A opção vai para a lixeira.',
                  confirmLabel: 'Mover para a lixeira',
                  danger: true
                })
                if (ok) await structural(() => window.api.deleteOption(o.id))
              }}
            >
              <Icon name="trash" />
            </button>
          </div>
        ))}
      </div>
      <div className="form-row add-row">
        <input className="form-input" placeholder="Nova opção" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button
          className="btn"
          disabled={!newName.trim()}
          onClick={async () => {
            await structural(() => window.api.createOption(data.project.id, props.listKey, newName))
            setNewName('')
          }}
        >
          <Icon name="plus" /> Adicionar
        </button>
      </div>
    </div>
  )
}

function MenusTab(): ReactNode {
  const data = useStore((s) => s.data)!
  const selects = data.fields.filter((f) => f.type === 'select')
  return (
    <>
      <OptionList
        listKey="objectives"
        title="Objetivos específicos"
        hint="Opções do campo “Objetivo específico relacionado” de cada trecho. Escreva aqui os objetivos reais do projeto."
      />
      {selects.map((f) => (
        <OptionList
          key={f.id}
          listKey={f.id}
          title={f.name}
          refTypes={f.role === 'source_type'}
          hint={
            f.role === 'source_type'
              ? `Cada tipo usa um modelo de referência (${ABNT_LABEL}). Você pode renomear os tipos e criar outros, escolhendo o modelo mais próximo.`
              : f.level === 'excerpt'
                ? 'Campo de cada trecho'
                : 'Campo geral da fonte'
          }
        />
      ))}
    </>
  )
}

// ------------------------------------------------------------------ Cores

function ColorsTab(): ReactNode {
  const data = useStore((s) => s.data)!
  const structural = useStructural()
  const valid = (hex: string): boolean => /^#[0-9a-fA-F]{6}$/.test(hex)
  return (
    <div className="card pad">
      <p className="muted small">
        Paleta usada pelas categorias e pelos destaques. No leitor (etapa 2), a cor fica por trás das letras com opacidade entre
        65% e 100%.
      </p>
      <div className="color-grid">
        {data.colors.map((c) => (
          <div className="color-row" key={c.id}>
            <input
              type="color"
              value={c.hex}
              onChange={(e) => void structural(() => window.api.updateColor(c.id, c.name, e.target.value.toUpperCase()))}
              aria-label={`Cor ${c.name}`}
            />
            <input
              className="form-input"
              defaultValue={c.name}
              key={c.name}
              onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && void structural(() => window.api.updateColor(c.id, e.target.value, c.hex))}
            />
            <input
              className="form-input mono"
              defaultValue={c.hex}
              key={c.hex}
              onBlur={(e) => {
                const v = e.target.value.trim().toUpperCase()
                const hex = v.startsWith('#') ? v : `#${v}`
                if (valid(hex) && hex !== c.hex) void structural(() => window.api.updateColor(c.id, c.name, hex))
                else e.target.value = c.hex
              }}
            />
          </div>
        ))}
      </div>
      <button className="btn" onClick={() => void structural(() => window.api.createColor(data.project.id, 'Nova cor', '#88CCEE'))}>
        <Icon name="plus" /> Adicionar cor
      </button>
    </div>
  )
}

// ------------------------------------------------------------------ Dados e backup

function DataTab(): ReactNode {
  const [info, setInfo] = useState<DataInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const showToast = useStore((s) => s.showToast)
  const init = useStore((s) => s.init)
  useEffect(() => {
    void window.api.dataInfo().then(setInfo)
  }, [])
  const run = async (fn: () => Promise<{ ok: boolean; path?: string; canceled?: boolean }>, done: string): Promise<boolean> => {
    setBusy(true)
    try {
      const r = await fn()
      if (r.ok) showToast(done)
      return r.ok
    } catch (err) {
      showToast(`Não foi possível concluir: ${cleanError(err)}`)
      return false
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="card pad">
      <h2>Onde ficam seus dados</h2>
      <p className="small">
        Tudo fica neste computador: nenhum documento é enviado para a internet.
      </p>
      {info && (
        <dl className="info-list">
          <dt>Pasta de dados</dt>
          <dd className="mono">{info.dataDir}</dd>
          <dt>Backups automáticos (1 por dia, guarda os 10 últimos)</dt>
          <dd className="mono">{info.autoBackupDir}</dd>
          <dt>Último backup automático</dt>
          <dd>{info.lastAutoBackup ? new Date(info.lastAutoBackup).toLocaleString('pt-BR') : 'ainda não houve'}</dd>
        </dl>
      )}
      <h2>Backup completo</h2>
      <p className="muted small">
        Gera um arquivo .zip com todos os projetos, fontes, trechos, configurações e arquivos anexados. Guarde uma cópia fora do
        computador (por exemplo, no iCloud Drive ou num pen drive). Exportar a planilha não substitui o backup.
      </p>
      <div className="row-actions">
        <button className="btn primary" disabled={busy} onClick={() => void run(() => window.api.backupNow(), 'Backup salvo.')}>
          <Icon name="save" /> Fazer backup agora
        </button>
        <button
          className="btn"
          disabled={busy}
          onClick={async () => {
            if (await run(() => window.api.restoreBackup(), 'Backup restaurado.')) await init()
          }}
        >
          <Icon name="restore" /> Restaurar um backup…
        </button>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Lixeira

function TrashTab(): ReactNode {
  const data = useStore((s) => s.data)!
  const confirm = useStore((s) => s.confirm)
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  const refreshProjects = useStore((s) => s.refreshProjects)
  const showToast = useStore((s) => s.showToast)
  const [items, setItems] = useState<TrashItem[]>([])
  const load = async (): Promise<void> => setItems(await window.api.listTrash(data.project.id))
  useEffect(() => {
    void load()
  }, [data.project.id])

  return (
    <div className="card pad">
      <p className="muted small">Itens excluídos ficam aqui até você restaurar ou excluir definitivamente.</p>
      {items.length === 0 ? (
        <p className="muted">A lixeira está vazia.</p>
      ) : (
        <table className="list-table">
          <thead>
            <tr>
              <th>Item</th>
              <th style={{ width: 200 }}>Tipo</th>
              <th style={{ width: 160 }}>Excluído em</th>
              <th style={{ width: 230 }} />
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={`${it.kind}:${it.id}`}>
                <td>{it.label}</td>
                <td className="muted">{it.detail}</td>
                <td className="muted small">{new Date(it.deleted_at).toLocaleString('pt-BR')}</td>
                <td className="row-actions-cell">
                  <button
                    className="btn tiny"
                    onClick={async () => {
                      await persist(() => window.api.restore(it.kind, it.id))
                      await Promise.all([load(), reload(), refreshProjects()])
                      showToast('Restaurado.')
                    }}
                  >
                    <Icon name="restore" size={12} /> Restaurar
                  </button>
                  <button
                    className="btn tiny danger ghost"
                    onClick={async () => {
                      const ok = await confirm({
                        title: 'Excluir definitivamente',
                        message: `“${it.label}” será apagado para sempre${it.kind === 'source' ? ', com todos os seus trechos' : it.kind === 'project' ? ', com tudo o que contém' : ''}. Isto não pode ser desfeito (a não ser restaurando um backup).`,
                        confirmLabel: 'Excluir para sempre',
                        danger: true
                      })
                      if (!ok) return
                      await persist(() => window.api.purge(it.kind, it.id))
                      await load()
                    }}
                  >
                    Excluir definitivamente
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
