import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useStore } from '../store'
import { LAYOUTS, visibleCount, type Area, type LayoutKind, type Panel, type Workspace as WS } from '../workspace'
import { Icon } from './common'
import { ReviewView } from '../views/ReviewView'
import { LibraryView } from '../views/LibraryView'
import { ReaderView } from '../views/ReaderView'
import { ThemesView } from '../views/ThemesView'
import { DraftsView } from '../views/DraftsView'

const PANEL_AREAS: { id: Area; label: string }[] = [
  { id: 'reader', label: 'Leitura (PDF)' },
  { id: 'review', label: 'Revisão de literatura' },
  { id: 'themes', label: 'Trechos por tema' },
  { id: 'drafts', label: 'Rascunhos' },
  { id: 'library', label: 'Biblioteca' }
]

/** Áreas que guardam estado na tela (posição de leitura, texto em edição): ficam montadas mesmo escondidas. */
const KEEP_MOUNTED: Area[] = ['reader', 'drafts']

type Split = WS['split']

/** Posição de cada painel e divisória na grade de cada layout (colunas/linhas com trilhas de 6px para as divisórias). */
function gridFor(layout: LayoutKind, sp: Split): { style: CSSProperties; cells: string[]; dividers: { area: string; axis: 'c1' | 'c2' | 'r' }[] } {
  const f = (n: number): string => `${n.toFixed(4)}fr`
  switch (layout) {
    case 'two':
      return {
        style: { gridTemplateColumns: `${f(sp.c1)} 6px ${f(1 - sp.c1)}`, gridTemplateRows: '1fr' },
        cells: ['1 / 1 / 2 / 2', '1 / 3 / 2 / 4'],
        dividers: [{ area: '1 / 2 / 2 / 3', axis: 'c1' }]
      }
    case 'three': {
      const c1 = Math.min(sp.c1, sp.c2 - 0.1)
      return {
        style: { gridTemplateColumns: `${f(c1)} 6px ${f(sp.c2 - c1)} 6px ${f(1 - sp.c2)}`, gridTemplateRows: '1fr' },
        cells: ['1 / 1 / 2 / 2', '1 / 3 / 2 / 4', '1 / 5 / 2 / 6'],
        dividers: [
          { area: '1 / 2 / 2 / 3', axis: 'c1' },
          { area: '1 / 4 / 2 / 5', axis: 'c2' }
        ]
      }
    }
    case 'bigLeft':
      return {
        style: { gridTemplateColumns: `${f(sp.c1)} 6px ${f(1 - sp.c1)}`, gridTemplateRows: `${f(sp.r)} 6px ${f(1 - sp.r)}` },
        cells: ['1 / 1 / 4 / 2', '1 / 3 / 2 / 4', '3 / 3 / 4 / 4'],
        dividers: [
          { area: '1 / 2 / 4 / 3', axis: 'c1' },
          { area: '2 / 3 / 3 / 4', axis: 'r' }
        ]
      }
    case 'bottomBig':
      return {
        style: { gridTemplateColumns: `${f(sp.c1)} 6px ${f(1 - sp.c1)}`, gridTemplateRows: `${f(sp.r)} 6px ${f(1 - sp.r)}` },
        cells: ['1 / 1 / 2 / 2', '1 / 3 / 2 / 4', '3 / 1 / 4 / 4'],
        dividers: [
          { area: '1 / 2 / 2 / 3', axis: 'c1' },
          { area: '2 / 1 / 3 / 4', axis: 'r' }
        ]
      }
    default:
      return { style: { gridTemplateColumns: '1fr', gridTemplateRows: '1fr' }, cells: ['1 / 1 / 2 / 2'], dividers: [] }
  }
}

export function Workspace(): ReactNode {
  const w = useStore((s) => s.workspace)
  const setWorkspace = useStore((s) => s.setWorkspace)
  const [drag, setDrag] = useState<Split | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const split = drag ?? w.split
  const count = visibleCount(w)
  const multi = count > 1
  const g = w.maximized ? gridFor('single', split) : gridFor(w.layout, split)

  const startDrag = (axis: 'c1' | 'c2' | 'r', ev: React.PointerEvent): void => {
    ev.preventDefault()
    const rect = gridRef.current!.getBoundingClientRect()
    let cur = { ...w.split }
    const move = (e: PointerEvent): void => {
      const v = axis === 'r' ? (e.clientY - rect.top) / rect.height : (e.clientX - rect.left) / rect.width
      let n = Math.min(0.85, Math.max(0.15, v))
      if (axis === 'c1' && w.layout === 'three') n = Math.min(n, cur.c2 - 0.12)
      if (axis === 'c2') n = Math.max(n, cur.c1 + 0.12)
      cur = { ...cur, [axis]: n }
      setDrag(cur)
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setDrag(null)
      setWorkspace({ ...useStore.getState().workspace, split: cur })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  let cellIdx = 0
  return (
    <div ref={gridRef} className={`workspace ${drag ? 'dragging' : ''}`} style={g.style}>
      {w.panels.map((p, i) => {
        const visible = w.maximized ? p.id === w.maximized : i < count
        const area = visible ? g.cells[cellIdx++] : undefined
        // Escondido: só continua montado se tem algo aberto (PDF ou rascunho) para não perder posição/texto.
        if (!visible && !(KEEP_MOUNTED.includes(p.area) && (p.fileId || p.draftId))) return null
        return (
          <PanelBox
            key={p.id}
            panel={p}
            visible={visible}
            gridArea={area}
            showHeader={multi || !!w.maximized}
            compact={multi && !w.maximized}
            focused={multi && w.focused === p.id && !w.maximized}
            maximized={w.maximized === p.id}
          />
        )
      })}
      {!w.maximized &&
        g.dividers.map((d) => (
          <div
            key={d.area}
            className={`ws-divider ${d.axis === 'r' ? 'row' : 'col'}`}
            style={{ gridArea: d.area }}
            onPointerDown={(e) => startDrag(d.axis, e)}
            role="separator"
            aria-orientation={d.axis === 'r' ? 'horizontal' : 'vertical'}
            aria-label="Ajustar tamanho das áreas"
          />
        ))}
    </div>
  )
}

function PanelBox(props: {
  panel: Panel
  visible: boolean
  gridArea?: string
  showHeader: boolean
  compact: boolean
  focused: boolean
  maximized: boolean
}): ReactNode {
  const { panel } = props
  const focusPanel = useStore((s) => s.focusPanel)
  const setPanelArea = useStore((s) => s.setPanelArea)
  const setWorkspace = useStore((s) => s.setWorkspace)
  const data = useStore((s) => s.data)
  const fileName = panel.area === 'reader' && panel.fileId ? data?.files.find((f) => f.id === panel.fileId)?.original_name : null

  const toggleMax = (): void => {
    const w = useStore.getState().workspace
    setWorkspace({ ...w, maximized: w.maximized ? null : panel.id, focused: panel.id })
  }

  let content: ReactNode
  if (panel.area === 'reader') content = <ReaderView panelId={panel.id} compact={props.compact} />
  else if (panel.area === 'review') content = <ReviewView />
  else if (panel.area === 'themes') content = <ThemesView />
  else if (panel.area === 'drafts') content = <DraftsView panelId={panel.id} compact={props.compact} />
  else content = <LibraryView />

  return (
    <section
      className={`ws-panel ${props.focused ? 'focused' : ''} ${props.visible ? '' : 'hidden'}`}
      style={{ gridArea: props.gridArea }}
      data-panel={panel.id}
      onPointerDownCapture={() => focusPanel(panel.id)}
      onFocusCapture={() => focusPanel(panel.id)}
      aria-hidden={!props.visible}
    >
      {props.showHeader && (
        <header className="ws-head">
          <select
            className="ws-area"
            value={panel.area}
            onChange={(e) => setPanelArea(panel.id, e.target.value as Area)}
            aria-label="O que mostrar nesta área"
          >
            {PANEL_AREAS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          {fileName && <span className="ws-file muted small">{fileName}</span>}
          <span className="spacer" />
          <button className="icon-btn" onClick={toggleMax} aria-label={props.maximized ? 'Restaurar layout' : 'Maximizar esta área'} title={props.maximized ? 'Restaurar layout' : 'Maximizar esta área'}>
            <Icon name={props.maximized ? 'minimize' : 'maximize'} size={14} />
          </button>
        </header>
      )}
      <div className="ws-body">{content}</div>
    </section>
  )
}

/** Escolha de layout (1 a 3 áreas), na barra superior. */
export function LayoutPicker(): ReactNode {
  const w = useStore((s) => s.workspace)
  const page = useStore((s) => s.page)
  const setWorkspace = useStore((s) => s.setWorkspace)
  const setArea = useStore((s) => s.setArea)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  return (
    <div className="layout-picker" ref={ref}>
      <button className={`btn small ${open ? 'active' : ''}`} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu">
        <LayoutGlyph kind={w.layout} /> Layout
      </button>
      {open && (
        <div className="layout-menu" role="menu">
          {LAYOUTS.map((l) => (
            <button
              key={l.kind}
              role="menuitemradio"
              aria-checked={w.layout === l.kind}
              className={`layout-opt ${w.layout === l.kind ? 'on' : ''}`}
              onClick={() => {
                setWorkspace({ ...w, layout: l.kind, maximized: null, focused: l.panels > 1 ? w.focused : w.panels[0].id })
                if (page) setArea(w.panels[0].area)
                setOpen(false)
              }}
            >
              <LayoutGlyph kind={l.kind} big />
              <span>{l.label}</span>
            </button>
          ))}
          <p className="muted small layout-note">Cada área escolhe o que mostrar no menu do topo dela. Arraste as divisórias para ajustar o tamanho.</p>
        </div>
      )}
    </div>
  )
}

function LayoutGlyph(props: { kind: LayoutKind; big?: boolean }): ReactNode {
  const s = props.big ? 30 : 16
  const r: [number, number, number, number][] = {
    single: [[1, 1, 22, 16]],
    two: [
      [1, 1, 10.5, 16],
      [12.5, 1, 10.5, 16]
    ],
    three: [
      [1, 1, 6.6, 16],
      [8.7, 1, 6.6, 16],
      [16.4, 1, 6.6, 16]
    ],
    bigLeft: [
      [1, 1, 12, 16],
      [14, 1, 9, 7.5],
      [14, 9.5, 9, 7.5]
    ],
    bottomBig: [
      [1, 1, 10.5, 6],
      [12.5, 1, 10.5, 6],
      [1, 8, 22, 9]
    ]
  }[props.kind] as [number, number, number, number][]
  return (
    <svg width={s * 1.35} height={s} viewBox="0 0 24 18" aria-hidden="true">
      {r.map(([x, y, w, h], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      ))}
    </svg>
  )
}
