// Filtros da revisão. Filtrar nunca altera dados: só decide o que aparece.
// Fontes e trechos continuam ligados; limpar o filtro devolve tudo.
import type { Excerpt, ProjectData, Source } from '@shared/types'
import { excerptText, fieldByRole, formatAuthors, isDate, referenceFor, sourceTitle } from './util'

export type YesNoFilter = 'Sim' | 'Não' | 'none'

export interface Filters {
  q: string
  sourceIds: string[]
  author: string
  yearFrom: number | null
  yearTo: number | null
  typeIds: string[]
  statusIds: string[]
  categoryIds: string[]
  /** Ids de objetivo; '__none' = trechos sem objetivo. */
  objectiveIds: string[]
  /** Campo Sim/Não → valor exigido ('none' = sem resposta, diferente de "Não"). */
  yesno: Record<string, YesNoFilter>
}

export const EMPTY_FILTERS: Filters = {
  q: '',
  sourceIds: [],
  author: '',
  yearFrom: null,
  yearTo: null,
  typeIds: [],
  statusIds: [],
  categoryIds: [],
  objectiveIds: [],
  yesno: {}
}

export function isActive(f: Filters): boolean {
  return (
    !!f.q.trim() ||
    f.sourceIds.length > 0 ||
    !!f.author.trim() ||
    f.yearFrom != null ||
    f.yearTo != null ||
    f.typeIds.length > 0 ||
    f.statusIds.length > 0 ||
    f.categoryIds.length > 0 ||
    f.objectiveIds.length > 0 ||
    Object.keys(f.yesno).length > 0
  )
}

/** Comparação sem acento e sem diferença de maiúsculas. */
export function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

export function excerptMatchesText(e: Excerpt, q: string): boolean {
  const n = norm(q)
  return [excerptText(e), e.text_extracted, e.comment, e.synthesis, e.cross_note].some((t) => norm(t ?? '').includes(n))
}

export function sourceMatchesText(data: ProjectData, s: Source, q: string): boolean {
  const n = norm(q)
  const fa = fieldByRole(data, 'authors')
  const hay = [sourceTitle(data, s), fa ? formatAuthors(s.values[fa.id]) : '', referenceFor(data, s).text]
  return hay.some((t) => norm(t).includes(n))
}

export interface FilterResult {
  sources: Source[]
  excerptsBySource: Map<string, Excerpt[]>
  excerptCount: number
  active: boolean
}

export function applyFilters(data: ProjectData, f: Filters): FilterResult {
  const all = new Map<string, Excerpt[]>()
  for (const s of data.sources) all.set(s.id, [])
  for (const e of data.excerpts) all.get(e.source_id)?.push(e)
  const active = isActive(f)
  if (!active) {
    return { sources: data.sources, excerptsBySource: all, excerptCount: data.excerpts.length, active }
  }

  const fAuthors = fieldByRole(data, 'authors')
  const fDate = fieldByRole(data, 'pub_date')
  const fType = fieldByRole(data, 'source_type')
  const fStatus = fieldByRole(data, 'read_status')
  const q = f.q.trim()
  const excerptLevel = f.categoryIds.length > 0 || f.objectiveIds.length > 0

  const sources: Source[] = []
  const bySource = new Map<string, Excerpt[]>()
  let count = 0
  for (const s of data.sources) {
    if (f.sourceIds.length && !f.sourceIds.includes(s.id)) continue
    if (f.author.trim()) {
      const a = fAuthors ? formatAuthors(s.values[fAuthors.id]) : ''
      if (!norm(a).includes(norm(f.author.trim()))) continue
    }
    if (f.yearFrom != null || f.yearTo != null) {
      const d = fDate ? s.values[fDate.id] : null
      const y = isDate(d) ? d.y : undefined
      if (y == null) continue
      if (f.yearFrom != null && y < f.yearFrom) continue
      if (f.yearTo != null && y > f.yearTo) continue
    }
    if (f.typeIds.length) {
      const v = fType ? s.values[fType.id] : null
      if (typeof v !== 'string' || !f.typeIds.includes(v)) continue
    }
    if (f.statusIds.length) {
      const v = fStatus ? s.values[fStatus.id] : null
      if (typeof v !== 'string' || !f.statusIds.includes(v)) continue
    }
    let yesOk = true
    for (const [fieldId, want] of Object.entries(f.yesno)) {
      const v = s.values[fieldId]
      const has = v === 'Sim' || v === 'Não' ? v : null
      if (want === 'none' ? has !== null : has !== want) yesOk = false
    }
    if (!yesOk) continue

    let ex = all.get(s.id) ?? []
    if (f.categoryIds.length) ex = ex.filter((e) => e.category_ids.some((c) => f.categoryIds.includes(c)))
    if (f.objectiveIds.length)
      ex = ex.filter((e) => f.objectiveIds.includes(e.objective_id ?? '__none'))
    const sourceHit = q ? sourceMatchesText(data, s, q) : true
    if (q && !sourceHit) ex = ex.filter((e) => excerptMatchesText(e, q))
    if ((excerptLevel || (q && !sourceHit)) && ex.length === 0) continue

    sources.push(s)
    bySource.set(s.id, ex)
    count += ex.length
  }
  return { sources, excerptsBySource: bySource, excerptCount: count, active }
}
