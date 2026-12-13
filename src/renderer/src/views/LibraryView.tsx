import { useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { Icon } from '../components/common'
import { SelectInput } from '../components/editors'
import { SourceDrawer } from '../components/SourceDrawer'
import { fieldByRole, fileOf, formatAuthors, optionsFor, sourceTitle } from '../util'
import { newSourceFromPdf } from '../pdfActions'

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

export function LibraryView(): ReactNode {
  const data = useStore((s) => s.data)!
  const setValue = useStore((s) => s.setSourceValue)
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  const openInReview = useStore((s) => s.openSourceInReview)
  const openInReader = useStore((s) => s.openInReader)
  const [query, setQuery] = useState('')
  const [drawer, setDrawer] = useState<string | null>(null)

  const fAuthors = fieldByRole(data, 'authors')
  const fType = fieldByRole(data, 'source_type')
  const fStatus = fieldByRole(data, 'read_status')

  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of data.excerpts) m.set(e.source_id, (m.get(e.source_id) ?? 0) + 1)
    return m
  }, [data.excerpts])

  const rows = useMemo(() => {
    const q = normalize(query.trim())
    return data.sources
      .map((s) => ({
        s,
        title: sourceTitle(data, s),
        authors: fAuthors ? formatAuthors(s.values[fAuthors.id]) : ''
      }))
      .filter((r) => !q || normalize(`${r.title} ${r.authors}`).includes(q))
      .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'))
  }, [data, query, fAuthors])

  const add = async (): Promise<void> => {
    let id: string | null = null
    await persist(async () => {
      id = (await window.api.createSource(data.project.id)).id
    })
    await reload()
    if (id) setDrawer(id)
  }

  return (
    <div className="page">
      <div className="view-head">
        <div className="view-title">
          <Icon name="library" size={18} />
          <h1>Biblioteca</h1>
          <span className="muted small">{data.sources.length} fonte(s)</span>
        </div>
        <div className="view-actions">
          <div className="search">
            <input
              placeholder="Buscar por título ou autoria…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar fontes"
            />
          </div>
          <button className="btn" onClick={() => void add()}>
            <Icon name="plus" /> Nova fonte (sem PDF)
          </button>
          <button
            className="btn primary"
            onClick={async () => {
              const r = await newSourceFromPdf()
              if (r) setDrawer(r.sourceId)
            }}
          >
            <Icon name="plus" /> Nova fonte a partir de PDF
          </button>
        </div>
      </div>
      <p className="muted small page-hint">
        Uma fonte pode existir antes da leitura e mesmo sem PDF; os campos podem ser preenchidos aos poucos. Preencher dados
        buscar por DOI chega na etapa 3.
      </p>
      <div className="card">
        <table className="list-table">
          <thead>
            <tr>
              <th>Título</th>
              <th style={{ width: '22%' }}>Autoria</th>
              <th style={{ width: 190 }}>Tipo de fonte</th>
              <th style={{ width: 140 }}>Status de leitura</th>
              <th style={{ width: 60 }}>PDF</th>
              <th style={{ width: 80 }}>Trechos</th>
              <th style={{ width: 210 }} />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, title, authors }) => (
              <tr key={s.id}>
                <td>
                  <button className="row-link" onClick={() => setDrawer(s.id)}>
                    {title}
                  </button>
                </td>
                <td className="muted">{authors || '—'}</td>
                <td>
                  {fType && (
                    <SelectInput
                      value={(s.values[fType.id] as string) ?? null}
                      options={optionsFor(data, fType.id)}
                      onChange={(v) => setValue(s.id, fType.id, v)}
                    />
                  )}
                </td>
                <td>
                  {fStatus && (
                    <SelectInput
                      value={(s.values[fStatus.id] as string) ?? null}
                      options={optionsFor(data, fStatus.id)}
                      onChange={(v) => setValue(s.id, fStatus.id, v)}
                    />
                  )}
                </td>
                <td className="num">{fileOf(data, s.id) ? <span className="tag">PDF</span> : <span className="muted">—</span>}</td>
                <td className="num">{counts.get(s.id) ?? 0}</td>
                <td className="row-actions-cell">
                  {fileOf(data, s.id) && (
                    <button className="btn tiny primary" onClick={() => openInReader(fileOf(data, s.id)!.id)}>
                      Ler
                    </button>
                  )}
                  <button className="btn tiny" onClick={() => setDrawer(s.id)}>
                    Ficha
                  </button>
                  <button className="btn tiny ghost" onClick={() => openInReview(s.id)}>
                    Na tabela
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="empty-row">
                  {query ? 'Nenhuma fonte encontrada para essa busca.' : 'Nenhuma fonte cadastrada ainda.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {drawer && <SourceDrawer sourceId={drawer} onClose={() => setDrawer(null)} showGoToReview />}
    </div>
  )
}
