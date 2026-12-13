import { useState, type ReactNode } from 'react'
import type { Category } from '@shared/types'
import { useStore } from '../store'
import { Modal } from './common'
import { applyFilters, EMPTY_FILTERS, type FilterResult } from '../filters'
import { fileSafe, reviewCsv, reviewSheet, themeCsv, themeSheet, type ThemeItem } from '../exporters'
import { cleanError } from '../util'

async function save(file: Parameters<typeof window.api.saveExport>[0]): Promise<void> {
  const st = useStore.getState()
  try {
    const r = await window.api.saveExport(file)
    if (r.ok) st.showToast(`Exportado: ${r.path}`)
  } catch (err) {
    st.showToast(`Não foi possível exportar: ${cleanError(err)}`)
  }
}

export function ExportReviewModal(props: { result: FilterResult; onClose: () => void }): ReactNode {
  const data = useStore((s) => s.data)!
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx')
  const [scope, setScope] = useState<'filtered' | 'all'>(props.result.active ? 'filtered' : 'all')
  const [includeHidden, setIncludeHidden] = useState(false)
  const [busy, setBusy] = useState(false)

  const run = async (): Promise<void> => {
    setBusy(true)
    const result = scope === 'all' ? applyFilters(data, EMPTY_FILTERS) : props.result
    const name = fileSafe(`${data.project.name} - revisão${scope === 'filtered' ? ' (filtrada)' : ''}`)
    await save(
      format === 'xlsx'
        ? { kind: 'xlsx', defaultName: name, sheets: [reviewSheet(data, result, { includeHidden })] }
        : { kind: 'csv', defaultName: name, text: reviewCsv(data, result, { includeHidden }) }
    )
    setBusy(false)
    props.onClose()
  }

  return (
    <Modal
      title="Exportar a revisão"
      onClose={props.onClose}
      width={560}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={busy} onClick={() => void run()}>
            {busy ? 'Exportando…' : 'Exportar'}
          </button>
        </>
      }
    >
      <fieldset className="radio-group">
        <legend>Formato</legend>
        <label>
          <input type="radio" checked={format === 'xlsx'} onChange={() => setFormat('xlsx')} /> Excel (.xlsx) — blocos por fonte,
          células mescladas e cores das categorias
        </label>
        <label>
          <input type="radio" checked={format === 'csv'} onChange={() => setFormat('csv')} /> CSV — uma linha por trecho, dados da
          fonte repetidos (separador “;”)
        </label>
      </fieldset>
      <fieldset className="radio-group">
        <legend>Conteúdo</legend>
        <label>
          <input type="radio" checked={scope === 'all'} onChange={() => setScope('all')} /> Projeto completo ({data.sources.length}{' '}
          fontes, {data.excerpts.length} trechos)
        </label>
        <label className={props.result.active ? '' : 'disabled'}>
          <input type="radio" disabled={!props.result.active} checked={scope === 'filtered'} onChange={() => setScope('filtered')} />{' '}
          Resultado filtrado
          {props.result.active
            ? ` (${props.result.sources.length} fontes, ${props.result.excerptCount} trechos)`
            : ' (nenhum filtro ativo)'}
        </label>
      </fieldset>
      <label className="check-row">
        <input type="checkbox" checked={includeHidden} onChange={(e) => setIncludeHidden(e.target.checked)} /> Incluir campos e
        categorias ocultos na tela
      </label>
      <p className="muted small">A exportação é uma cópia para consulta; ela não substitui o backup completo (Configurações → Dados e backup).</p>
    </Modal>
  )
}

export async function exportTheme(cat: Category, items: ThemeItem[], format: 'xlsx' | 'csv'): Promise<void> {
  const data = useStore.getState().data!
  const name = fileSafe(`${data.project.name} - ${cat.name}`)
  await save(
    format === 'xlsx'
      ? { kind: 'xlsx', defaultName: name, sheets: [themeSheet(data, cat, items)] }
      : { kind: 'csv', defaultName: name, text: themeCsv(data, cat, items) }
  )
}
