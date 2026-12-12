import { useEffect, useRef, type ReactNode } from 'react'
import { useStore } from '../store'
import { Icon } from './common'
import { BASE_SUBS } from '../views/columns'

/** Mostrar/ocultar e recolher colunas. Só muda a visualização: nenhum dado é apagado. */
export function ColumnsPanel(props: { onClose: () => void }): ReactNode {
  const data = useStore((s) => s.data)!
  const updateCategory = useStore((s) => s.updateCategory)
  const updateView = useStore((s) => s.updateView)
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  const setArea = useStore((s) => s.setArea)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) props.onClose()
    }
    const t = setTimeout(() => window.addEventListener('mousedown', onDown), 0)
    return () => {
      clearTimeout(t)
      window.removeEventListener('mousedown', onDown)
    }
  }, [props])

  const hiddenSubs = data.project.view.hiddenSubfields
  const toggleField = async (id: string, hidden: boolean): Promise<void> => {
    await persist(() => window.api.updateField(id, { hidden }))
    await reload()
  }
  const colorOf = (id: string | null): string | undefined => data.colors.find((c) => c.id === id)?.hex

  return (
    <div className="popover columns-panel" ref={ref}>
      <p className="muted small">Ocultar ou recolher só muda a visualização. Nenhum dado é apagado.</p>
      <div className="columns-grid">
        <section>
          <h3>Informações gerais da fonte</h3>
          {data.fields
            .filter((f) => f.level === 'source')
            .map((f) => (
              <label key={f.id} className="check-row">
                <input type="checkbox" checked={!f.hidden} onChange={(e) => void toggleField(f.id, !e.target.checked)} />
                {f.name}
              </label>
            ))}
        </section>
        <section>
          <h3>Categorias</h3>
          {data.categories.map((c) => (
            <div key={c.id} className="check-row">
              <label>
                <input type="checkbox" checked={!c.hidden} onChange={(e) => updateCategory(c.id, { hidden: !e.target.checked })} />
                <span className="swatch" style={{ background: colorOf(c.color_id) }} />
                {c.name}
              </label>
              <button
                className="link-btn small"
                onClick={() => updateCategory(c.id, { collapsed: !c.collapsed })}
                disabled={c.hidden}
              >
                {c.collapsed ? 'expandir' : 'recolher'}
              </button>
            </div>
          ))}
          <div className="row-actions">
            <button className="btn small" onClick={() => data.categories.forEach((c) => updateCategory(c.id, { collapsed: true }))}>
              Recolher todas
            </button>
            <button className="btn small" onClick={() => data.categories.forEach((c) => updateCategory(c.id, { collapsed: false }))}>
              Expandir todas
            </button>
          </div>
        </section>
        <section>
          <h3>Campos de cada trecho</h3>
          {BASE_SUBS.map((s) => (
            <label key={s.key} className="check-row">
              <input
                type="checkbox"
                disabled={s.key === 'text'}
                checked={s.key === 'text' || !hiddenSubs.includes(s.key)}
                onChange={(e) =>
                  updateView({
                    hiddenSubfields: e.target.checked ? hiddenSubs.filter((k) => k !== s.key) : [...hiddenSubs, s.key]
                  })
                }
              />
              {s.label}
            </label>
          ))}
          {data.fields
            .filter((f) => f.level === 'excerpt')
            .map((f) => (
              <label key={f.id} className="check-row">
                <input type="checkbox" checked={!f.hidden} onChange={(e) => void toggleField(f.id, !e.target.checked)} />
                {f.name}
              </label>
            ))}
          <button
            className="btn small"
            onClick={() => {
              props.onClose()
              setArea('settings')
            }}
          >
            <Icon name="edit" size={13} /> Editar estrutura…
          </button>
        </section>
      </div>
    </div>
  )
}
