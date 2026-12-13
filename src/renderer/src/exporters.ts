// Monta as exportações (Excel com blocos mesclados e cores; CSV tabular) a partir do que a tela mostra.
import type { Category, Excerpt, FieldDef, ProjectData, SheetCell, SheetSpec, Source } from '@shared/types'
import { BASE_SUBS, type SubDef } from './views/columns'
import { displayValue } from './components/editors'
import type { FilterResult } from './filters'
import { contrastText, excerptText, mixHex, optionName, pageLabel, referenceFor, sourceShortLabel, sourceTitle } from './util'

export interface ReviewExportOptions {
  /** Inclui campos, categorias e subcampos ocultos na tela. */
  includeHidden: boolean
}

function sourceFields(data: ProjectData, includeHidden: boolean): FieldDef[] {
  const list = data.fields.filter((f) => f.level === 'source' && (includeHidden || !f.hidden))
  const title = list.find((f) => f.role === 'title')
  return title ? [title, ...list.filter((f) => f !== title)] : list
}

function subDefs(data: ProjectData, includeHidden: boolean): SubDef[] {
  const hidden = new Set(data.project.view.hiddenSubfields)
  return [
    ...BASE_SUBS.filter((s) => s.key === 'text' || includeHidden || !hidden.has(s.key)),
    ...data.fields
      .filter((f) => f.level === 'excerpt' && (includeHidden || !f.hidden))
      .map((f) => ({ key: `x:${f.id}`, label: f.name, width: 180, field: f }))
  ]
}

function genCell(data: ProjectData, s: Source, f: FieldDef): SheetCell {
  if (f.role === 'reference') {
    const r = referenceFor(data, s)
    return { v: r.text, rich: r.segments }
  }
  if (f.role === 'title') return { v: sourceTitle(data, s), bold: true }
  return { v: displayValue(f, s.values[f.id], data) }
}

function subValue(data: ProjectData, e: Excerpt, sub: SubDef): string {
  switch (sub.key) {
    case 'text': {
      const p = pageLabel(e)
      return p ? `${excerptText(e)} (${p})` : excerptText(e)
    }
    case 'comment':
    case 'synthesis':
    case 'cross_note':
      return e[sub.key]
    case 'objective':
      return optionName(data, e.objective_id)
    default:
      return sub.field ? displayValue(sub.field, e.values[sub.field.id], data) : ''
  }
}

const px = (w: number): number => Math.max(8, Math.round(w / 7))

export function reviewSheet(data: ProjectData, result: FilterResult, opts: ReviewExportOptions): SheetSpec {
  const gen = sourceFields(data, opts.includeHidden)
  const subs = subDefs(data, opts.includeHidden)
  const cats = data.categories.filter((c) => opts.includeHidden || !c.hidden)
  const colorOf = (c: Category): string | undefined => data.colors.find((x) => x.id === c.color_id)?.hex
  const widths = data.project.view.colWidths

  const header1: (SheetCell | null)[] = []
  const header2: (SheetCell | null)[] = []
  const merges: SheetSpec['merges'] = []
  const colWidths: number[] = []
  gen.forEach((f, i) => {
    header1.push({ v: f.role === 'title' ? 'Fonte' : f.name, bold: true, fill: '#EFEEEA' })
    header2.push(null)
    merges.push({ r1: 1, c1: i + 1, r2: 2, c2: i + 1 })
    colWidths.push(px(widths[`f:${f.id}`] ?? (f.role === 'reference' ? 320 : f.role === 'title' ? 240 : 160)))
  })
  for (const c of cats) {
    const hex = colorOf(c)
    const start = header1.length + 1
    subs.forEach((sub, j) => {
      header1.push(j === 0 ? { v: c.name, bold: true, center: true, fill: hex, color: contrastText(hex) } : null)
      header2.push({ v: sub.label, bold: true, fill: mixHex(hex, 0.45) })
      colWidths.push(px(widths[`${c.id}:${sub.key}`] ?? sub.width))
    })
    merges.push({ r1: 1, c1: start, r2: 1, c2: start + subs.length - 1 })
  }

  const body: (SheetCell | null)[][] = []
  for (const s of result.sources) {
    const ex = result.excerptsBySource.get(s.id) ?? []
    const rows: (Excerpt | null)[] = ex.length ? ex : [null]
    const r0 = body.length + 3
    rows.forEach((e, ri) => {
      const last = ri === rows.length - 1
      const row: (SheetCell | null)[] = gen.map((f) => (ri === 0 ? { ...genCell(data, s, f), blockEnd: rows.length === 1 } : { v: '', blockEnd: last }))
      for (const c of cats) {
        const hex = colorOf(c)
        const filled = !!e && e.category_ids.includes(c.id)
        for (const sub of subs) {
          row.push({ v: filled && e ? subValue(data, e, sub) : '', fill: mixHex(hex, filled ? 0.3 : 0.1), blockEnd: last })
        }
      }
      body.push(row)
    })
    if (rows.length > 1) gen.forEach((_, i) => merges.push({ r1: r0, c1: i + 1, r2: r0 + rows.length - 1, c2: i + 1 }))
    // A célula mesclada usa a borda da primeira linha: marca o fim do bloco nela também.
    if (rows.length > 1) gen.forEach((_, i) => ((body[r0 - 3][i] as SheetCell).blockEnd = true))
  }
  return { name: 'Revisão de literatura', widths: colWidths, header: [header1, header2], body, merges, freeze: { rows: 2, cols: 1 } }
}

// ---------------------------------------------------------------- CSV

function csvLine(values: string[]): string {
  return values.map((v) => (/[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(';')
}

/** CSV tabular: uma linha por trecho, repetindo os dados da fonte (aceitável neste formato). */
export function reviewCsv(data: ProjectData, result: FilterResult, opts: ReviewExportOptions): string {
  const gen = sourceFields(data, opts.includeHidden)
  const xf = data.fields.filter((f) => f.level === 'excerpt' && (opts.includeHidden || !f.hidden))
  const catName = (id: string | null): string => data.categories.find((c) => c.id === id)?.name ?? ''
  const head = [
    ...gen.map((f) => (f.role === 'title' ? 'Título' : f.name)),
    'Categoria',
    'Outras categorias',
    'Trecho',
    'Página do arquivo',
    'Página impressa',
    'Comentários',
    'Síntese',
    'Nota de análise entre fontes',
    'Objetivo específico relacionado',
    ...xf.map((f) => f.name),
    'Inserção manual'
  ]
  const lines = [csvLine(head)]
  for (const s of result.sources) {
    const src = gen.map((f) => genCell(data, s, f).v)
    const ex = result.excerptsBySource.get(s.id) ?? []
    if (ex.length === 0) lines.push(csvLine([...src, ...Array(head.length - src.length).fill('')]))
    for (const e of ex) {
      const primary = e.primary_category_id ?? e.category_ids[0] ?? null
      const pages = e.page_start == null ? '' : e.page_end != null && e.page_end !== e.page_start ? `${e.page_start}-${e.page_end}` : String(e.page_start)
      lines.push(
        csvLine([
          ...src,
          catName(primary),
          e.category_ids.filter((c) => c !== primary).map(catName).join(', '),
          excerptText(e),
          pages,
          e.printed_page ?? '',
          e.comment,
          e.synthesis,
          e.cross_note,
          optionName(data, e.objective_id),
          ...xf.map((f) => displayValue(f, e.values[f.id], data)),
          e.is_manual ? 'Sim' : 'Não'
        ])
      )
    }
  }
  return lines.join('\r\n')
}

// ---------------------------------------------------------------- Trechos por tema

export interface ThemeItem {
  excerpt: Excerpt
  source: Source
}

const THEME_HEAD = ['Fonte', 'Referência ABNT', 'Página', 'Trecho', 'Comentários', 'Síntese', 'Nota de análise entre fontes', 'Objetivo', 'Outras categorias']

function themeRow(data: ProjectData, cat: Category, it: ThemeItem): { cells: string[]; rich: SheetCell['rich'] } {
  const r = referenceFor(data, it.source)
  const others = it.excerpt.category_ids
    .filter((id) => id !== cat.id)
    .map((id) => data.categories.find((c) => c.id === id)?.name ?? '')
    .join(', ')
  return {
    cells: [
      sourceShortLabel(data, it.source) || sourceTitle(data, it.source),
      r.text,
      pageLabel(it.excerpt),
      excerptText(it.excerpt),
      it.excerpt.comment,
      it.excerpt.synthesis,
      it.excerpt.cross_note,
      optionName(data, it.excerpt.objective_id),
      others
    ],
    rich: r.segments
  }
}

export function themeSheet(data: ProjectData, cat: Category, items: ThemeItem[]): SheetSpec {
  const hex = data.colors.find((x) => x.id === cat.color_id)?.hex
  const header = [THEME_HEAD.map((h) => ({ v: h, bold: true, fill: hex, color: contrastText(hex) }))]
  const body = items.map((it) => {
    const { cells, rich } = themeRow(data, cat, it)
    return cells.map((v, i): SheetCell => (i === 1 ? { v, rich } : { v, fill: i === 3 ? mixHex(hex, 0.25) : undefined }))
  })
  return { name: cat.name, widths: [22, 50, 9, 60, 36, 36, 36, 20, 24], header, body, merges: [], freeze: { rows: 1, cols: 1 } }
}

export function themeCsv(data: ProjectData, cat: Category, items: ThemeItem[]): string {
  return [csvLine(THEME_HEAD), ...items.map((it) => csvLine(themeRow(data, cat, it).cells))].join('\r\n')
}

export function fileSafe(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
}
