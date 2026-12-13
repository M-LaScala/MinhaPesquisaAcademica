import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { Icon } from './common'
import { isActive, type Filters, type YesNoFilter } from '../filters'
import { fieldByRole, optionsFor, sourceShortLabel, sourceTitle } from '../util'

/** Busca e filtros da revisão. Mostra o que está ativo e permite limpar com um clique. */
export function FilterBar(props: { shown: { sources: number; excerpts: number } }): ReactNode {
  const data = useStore((s) => s.data)!
  const filters = useStore((s) => s.filters)
  const setFilters = useStore((s) => s.setFilters)
  const clearFilters = useStore((s) => s.clearFilters)
  const [q, setQ] = useState(filters.q)
  const [open, setOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => setQ(filters.q), [filters.q])
  useEffect(() => {
    const t = setTimeout(() => q !== filters.q && setFilters({ q }), 220)
    return () => clearTimeout(t)
  }, [q, filters.q, setFilters])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Element
      if (panelRef.current && !panelRef.current.contains(t) && !t.closest('.filter-toggle')) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])

  const chips = activeChips(filters)
  const active = isActive(filters)
  return (
    <div className="filter-bar">
      <div className="search-box">
        <Icon name="search" size={14} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar em títulos, autores, trechos, comentários, sínteses e notas"
          aria-label="Buscar na revisão"
        />
        {q && (
          <button className="icon-btn" onClick={() => setQ('')} aria-label="Limpar busca">
            <Icon name="close" size={12} />
          </button>
        )}
      </div>
      <button className={`btn small filter-toggle ${open || chips.length ? 'active' : ''}`} onClick={() => setOpen((v) => !v)}>
        <Icon name="filter" size={14} /> Filtros{chips.length ? ` (${chips.length})` : ''}
      </button>
      {chips.map((c) => (
        <span className="chip active-filter" key={c.key}>
          {c.label}
          <button className="icon-btn" onClick={() => setFilters(c.clear)} aria-label={`Remover filtro ${c.label}`}>
            <Icon name="close" size={11} />
          </button>
        </span>
      ))}
      {active && (
        <>
          <span className="muted small">
            Mostrando {props.shown.excerpts} de {data.excerpts.length} trechos em {props.shown.sources} de {data.sources.length}{' '}
            fontes
          </span>
          <button className="link-btn small" onClick={clearFilters}>
            Limpar filtros
          </button>
        </>
      )}
      {open && (
        <div className="filter-panel" ref={panelRef}>
          <FilterPanel />
        </div>
      )}
    </div>
  )

  function activeChips(f: Filters): { key: string; label: string; clear: Partial<Filters> }[] {
    const out: { key: string; label: string; clear: Partial<Filters> }[] = []
    const name = (id: string): string => data.options.find((o) => o.id === id)?.name ?? '?'
    if (f.sourceIds.length) out.push({ key: 'src', label: `Fontes: ${f.sourceIds.length}`, clear: { sourceIds: [] } })
    if (f.author.trim()) out.push({ key: 'aut', label: `Autoria: ${f.author}`, clear: { author: '' } })
    if (f.yearFrom != null || f.yearTo != null)
      out.push({ key: 'year', label: `Ano: ${f.yearFrom ?? '…'}–${f.yearTo ?? '…'}`, clear: { yearFrom: null, yearTo: null } })
    if (f.typeIds.length) out.push({ key: 'type', label: `Tipo: ${f.typeIds.map(name).join(', ')}`, clear: { typeIds: [] } })
    if (f.statusIds.length) out.push({ key: 'st', label: `Status: ${f.statusIds.map(name).join(', ')}`, clear: { statusIds: [] } })
    if (f.categoryIds.length)
      out.push({
        key: 'cat',
        label: `Categoria: ${f.categoryIds.map((id) => data.categories.find((c) => c.id === id)?.name ?? '?').join(', ')}`,
        clear: { categoryIds: [] }
      })
    if (f.objectiveIds.length)
      out.push({
        key: 'obj',
        label: `Objetivo: ${f.objectiveIds.map((id) => (id === '__none' ? 'sem objetivo' : name(id))).join(', ')}`,
        clear: { objectiveIds: [] }
      })
    for (const [fid, v] of Object.entries(f.yesno)) {
      const field = data.fields.find((x) => x.id === fid)
      const rest = { ...f.yesno }
      delete rest[fid]
      out.push({
        key: `yn:${fid}`,
        label: `${shorten(field?.name ?? '?')}: ${v === 'none' ? 'sem resposta' : v}`,
        clear: { yesno: rest }
      })
    }
    return out
  }
}

function shorten(s: string): string {
  return s.length > 34 ? s.slice(0, 32) + '…' : s
}

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
}

function FilterPanel(): ReactNode {
  const data = useStore((s) => s.data)!
  const f = useStore((s) => s.filters)
  const set = useStore((s) => s.setFilters)
  const fType = fieldByRole(data, 'source_type')
  const fStatus = fieldByRole(data, 'read_status')
  const yesnoFields = data.fields.filter((x) => x.level === 'source' && x.type === 'yesno')
  const colorOf = (id: string | null): string | undefined => data.colors.find((c) => c.id === id)?.hex

  return (
    <div className="filter-grid">
      <section>
        <h3>Categoria</h3>
        <div className="chip-list">
          {data.categories.map((c) => (
            <button
              key={c.id}
              className={`chip toggle ${f.categoryIds.includes(c.id) ? 'on' : ''}`}
              onClick={() => set({ categoryIds: toggle(f.categoryIds, c.id) })}
            >
              <span className="swatch" style={{ background: colorOf(c.color_id) }} />
              {c.name}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>Objetivo específico</h3>
        <div className="chip-list">
          {[...optionsFor(data, 'objectives'), { id: '__none', name: 'Sem objetivo' }].map((o) => (
            <button
              key={o.id}
              className={`chip toggle ${f.objectiveIds.includes(o.id) ? 'on' : ''}`}
              onClick={() => set({ objectiveIds: toggle(f.objectiveIds, o.id) })}
            >
              {o.name}
            </button>
          ))}
        </div>
      </section>
      {fType && (
        <section>
          <h3>{fType.name}</h3>
          <div className="chip-list">
            {optionsFor(data, fType.id).map((o) => (
              <button key={o.id} className={`chip toggle ${f.typeIds.includes(o.id) ? 'on' : ''}`} onClick={() => set({ typeIds: toggle(f.typeIds, o.id) })}>
                {o.name}
              </button>
            ))}
          </div>
        </section>
      )}
      {fStatus && (
        <section>
          <h3>{fStatus.name}</h3>
          <div className="chip-list">
            {optionsFor(data, fStatus.id).map((o) => (
              <button
                key={o.id}
                className={`chip toggle ${f.statusIds.includes(o.id) ? 'on' : ''}`}
                onClick={() => set({ statusIds: toggle(f.statusIds, o.id) })}
              >
                {o.name}
              </button>
            ))}
          </div>
        </section>
      )}
      <section>
        <h3>Autoria e ano</h3>
        <div className="form-row">
          <input
            className="form-input grow"
            placeholder="Sobrenome ou instituição"
            value={f.author}
            onChange={(e) => set({ author: e.target.value })}
            aria-label="Filtrar por autoria"
          />
          <input
            className="form-input year"
            type="number"
            placeholder="de"
            value={f.yearFrom ?? ''}
            onChange={(e) => set({ yearFrom: e.target.value ? Number(e.target.value) : null })}
            aria-label="Ano inicial"
          />
          <input
            className="form-input year"
            type="number"
            placeholder="até"
            value={f.yearTo ?? ''}
            onChange={(e) => set({ yearTo: e.target.value ? Number(e.target.value) : null })}
            aria-label="Ano final"
          />
        </div>
      </section>
      {yesnoFields.map((field) => (
        <section key={field.id}>
          <h3>{field.name}</h3>
          <div className="segmented">
            {(
              [
                [null, 'Todas'],
                ['Sim', 'Sim'],
                ['Não', 'Não'],
                ['none', 'Sem resposta']
              ] as [YesNoFilter | null, string][]
            ).map(([v, label]) => (
              <button
                key={label}
                className={(f.yesno[field.id] ?? null) === v ? 'on' : ''}
                onClick={() => {
                  const next = { ...f.yesno }
                  if (v) next[field.id] = v
                  else delete next[field.id]
                  set({ yesno: next })
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </section>
      ))}
      <section className="span-2">
        <h3>Fontes</h3>
        <div className="source-pick">
          {data.sources.map((s) => (
            <label key={s.id} className="check-row">
              <input type="checkbox" checked={f.sourceIds.includes(s.id)} onChange={() => set({ sourceIds: toggle(f.sourceIds, s.id) })} />
              <span>
                {sourceTitle(data, s)} <span className="muted small">{sourceShortLabel(data, s)}</span>
              </span>
            </label>
          ))}
        </div>
      </section>
    </div>
  )
}
