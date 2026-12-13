import { useMemo, useState, type ReactNode } from 'react'
import type { Excerpt } from '@shared/types'
import { useStore } from '../store'
import { Icon } from '../components/common'
import { EditableText, SelectInput } from '../components/editors'
import { ExcerptModal } from '../components/ExcerptModals'
import { exportTheme } from '../components/ExportModal'
import { RefText } from '../components/Reference'
import { excerptMatchesText } from '../filters'
import type { ThemeItem } from '../exporters'
import { excerptText, optionsFor, pageLabel, referenceFor, softTint, sourceShortLabel, sourceTitle } from '../util'

const CAT_KEY = 'minha-pesquisa:tema-atual'

/** Outra visão dos mesmos trechos: tudo o que foi classificado numa categoria, de todas as fontes. */
export function ThemesView(): ReactNode {
  const data = useStore((s) => s.data)!
  const [catId, setCatId] = useState<string | null>(() => localStorage.getItem(CAT_KEY))
  const [q, setQ] = useState('')
  const [objective, setObjective] = useState<string>('')
  const [includeSecondary, setIncludeSecondary] = useState(true)
  const [openExcerpt, setOpenExcerpt] = useState<string | null>(null)

  const cat = data.categories.find((c) => c.id === catId) ?? data.categories[0]
  const colorOf = (id: string | null): string | undefined => data.colors.find((c) => c.id === id)?.hex
  const sourceById = useMemo(() => new Map(data.sources.map((s) => [s.id, s])), [data.sources])

  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of data.excerpts) for (const c of e.category_ids) m.set(c, (m.get(c) ?? 0) + 1)
    return m
  }, [data.excerpts])

  const items: ThemeItem[] = useMemo(() => {
    if (!cat) return []
    const order = new Map(data.sources.map((s, i) => [s.id, i]))
    return data.excerpts
      .filter((e) => (includeSecondary ? e.category_ids.includes(cat.id) : (e.primary_category_id ?? e.category_ids[0]) === cat.id))
      .filter((e) => !objective || (objective === '__none' ? !e.objective_id : e.objective_id === objective))
      .filter((e) => !q.trim() || excerptMatchesText(e, q.trim()))
      .sort((a, b) => (order.get(a.source_id) ?? 0) - (order.get(b.source_id) ?? 0) || a.sort_key - b.sort_key)
      .map((e) => ({ excerpt: e, source: sourceById.get(e.source_id)! }))
      .filter((it) => !!it.source)
  }, [data, cat, includeSecondary, objective, q, sourceById])

  const groups = useMemo(() => {
    const out: { sourceId: string; items: ThemeItem[] }[] = []
    for (const it of items) {
      const last = out[out.length - 1]
      if (last && last.sourceId === it.source.id) last.items.push(it)
      else out.push({ sourceId: it.source.id, items: [it] })
    }
    return out
  }, [items])

  if (!cat) return <div className="page">Nenhuma categoria configurada.</div>
  const hex = colorOf(cat.color_id)

  return (
    <div className="themes-view">
      <nav className="theme-list" aria-label="Categorias">
        <div className="theme-list-head muted small">Categorias</div>
        {data.categories.map((c) => (
          <button
            key={c.id}
            className={`theme-item ${c.id === cat.id ? 'on' : ''}`}
            onClick={() => {
              setCatId(c.id)
              localStorage.setItem(CAT_KEY, c.id)
            }}
          >
            <span className="swatch big" style={{ background: colorOf(c.color_id) }} />
            <span className="theme-name">{c.name}</span>
            <span className="count">{counts.get(c.id) ?? 0}</span>
          </button>
        ))}
      </nav>
      <section className="theme-main">
        <div className="theme-head" style={{ borderColor: hex }}>
          <div className="view-title">
            <span className="swatch big" style={{ background: hex }} />
            <h1>{cat.name}</h1>
            <span className="muted small">
              {items.length} trecho(s) de {groups.length} fonte(s)
            </span>
          </div>
          <div className="view-actions">
            <button className="btn" disabled={!items.length} onClick={() => void exportTheme(cat, items, 'xlsx')}>
              <Icon name="download" /> Excel
            </button>
            <button className="btn" disabled={!items.length} onClick={() => void exportTheme(cat, items, 'csv')}>
              <Icon name="download" /> CSV
            </button>
          </div>
        </div>
        <div className="filter-bar">
          <div className="search-box">
            <Icon name="search" size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nos trechos, comentários e notas deste tema" aria-label="Buscar no tema" />
          </div>
          <select className="form-input auto" value={objective} onChange={(e) => setObjective(e.target.value)} aria-label="Filtrar por objetivo">
            <option value="">Todos os objetivos</option>
            {optionsFor(data, 'objectives').map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
            <option value="__none">Sem objetivo</option>
          </select>
          <label className="check-row small">
            <input type="checkbox" checked={includeSecondary} onChange={(e) => setIncludeSecondary(e.target.checked)} /> Incluir trechos em
            que esta é uma categoria adicional
          </label>
        </div>
        <div className="theme-scroll">
          {groups.length === 0 && (
            <div className="empty-state">
              <p>Nenhum trecho nesta categoria{q || objective ? ' com esses filtros' : ''}.</p>
              <p className="muted small">Trechos entram aqui quando você destaca no PDF ou cria um trecho nesta categoria.</p>
            </div>
          )}
          {groups.map((g) => {
            const s = sourceById.get(g.sourceId)!
            return (
              <article className="theme-group" key={g.sourceId}>
                <header>
                  <strong>{sourceTitle(data, s)}</strong>
                  <span className="muted small"> {sourceShortLabel(data, s)}</span>
                  <div className="theme-ref small">
                    <RefText r={referenceFor(data, s)} />
                  </div>
                </header>
                {g.items.map((it) => (
                  <ThemeCard key={it.excerpt.id} e={it.excerpt} catId={cat.id} tint={softTint(hex, 0.22)} onOpen={setOpenExcerpt} />
                ))}
              </article>
            )
          })}
        </div>
      </section>
      {openExcerpt && <ExcerptModal excerptId={openExcerpt} onClose={() => setOpenExcerpt(null)} />}
    </div>
  )
}

function ThemeCard(props: { e: Excerpt; catId: string; tint: string; onOpen: (id: string) => void }): ReactNode {
  const { e } = props
  const data = useStore((s) => s.data)!
  const update = useStore((s) => s.updateExcerpt)
  const openInReader = useStore((s) => s.openInReader)
  const openSourceInReview = useStore((s) => s.openSourceInReview)
  const others = e.category_ids.filter((id) => id !== props.catId)
  return (
    <div className="theme-card" data-excerpt={e.id}>
      <blockquote style={{ background: props.tint }}>
        {excerptText(e)}
        <div className="excerpt-meta">
          {pageLabel(e) && <span className="badge">{pageLabel(e)}</span>}
          {e.is_manual && <span className="badge subtle">manual</span>}
          {others.map((id) => {
            const c = data.categories.find((x) => x.id === id)
            const hex = data.colors.find((x) => x.id === c?.color_id)?.hex
            return c ? (
              <span key={id} className="cat-chip small">
                <span className="swatch" style={{ background: hex }} />
                {c.name}
              </span>
            ) : null
          })}
        </div>
      </blockquote>
      <div className="theme-fields">
        <label>
          <span>Comentários</span>
          <EditableText value={e.comment} multiline expandTitle="Comentários" onCommit={(v) => update(e.id, { comment: v })} />
        </label>
        <label>
          <span>Síntese</span>
          <EditableText value={e.synthesis} multiline expandTitle="Síntese" onCommit={(v) => update(e.id, { synthesis: v })} />
        </label>
        <label>
          <span>Nota de análise entre fontes</span>
          <EditableText value={e.cross_note} multiline expandTitle="Nota de análise entre fontes" onCommit={(v) => update(e.id, { cross_note: v })} />
        </label>
        <label>
          <span>Objetivo</span>
          <SelectInput value={e.objective_id} options={optionsFor(data, 'objectives')} onChange={(v) => update(e.id, { objective_id: v })} />
        </label>
      </div>
      <div className="theme-actions">
        {e.source_file_id && (
          <button className="btn tiny" onClick={() => openInReader(e.source_file_id!, e.id)}>
            Abrir no PDF
          </button>
        )}
        <button
          className="btn tiny"
          onClick={() => {
            openSourceInReview(e.source_id)
            useStore.setState({ focusExcerptId: e.id })
          }}
        >
          Ver na tabela
        </button>
        <button className="btn tiny ghost" onClick={() => props.onOpen(e.id)}>
          Trecho e categorias…
        </button>
      </div>
    </div>
  )
}
