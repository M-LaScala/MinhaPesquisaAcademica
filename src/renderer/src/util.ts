import { referenceOf, type BiblioData, type Reference } from '@shared/abnt'
import type { Author, Excerpt, FieldDef, FieldValue, OptionItem, PartialDate, ProjectData, Source, SourceFile } from '@shared/types'

export const MONTHS_ABNT = ['jan.', 'fev.', 'mar.', 'abr.', 'maio', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.']
export const MONTHS_FULL = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro'
]

export function isAuthors(v: FieldValue | undefined): v is Author[] {
  return Array.isArray(v)
}

export function isDate(v: FieldValue | undefined): v is PartialDate {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

export function formatDate(v: FieldValue | undefined): string {
  if (!isDate(v)) return ''
  const parts: string[] = []
  if (v.d) parts.push(String(v.d).padStart(2, '0'))
  if (v.m) parts.push(MONTHS_ABNT[v.m - 1])
  if (v.y) parts.push(String(v.y))
  return parts.join(' ')
}

export function authorName(a: Author): string {
  if (a.org) return a.family
  return [a.family, a.given].filter(Boolean).join(', ')
}

export function formatAuthors(v: FieldValue | undefined): string {
  if (!isAuthors(v)) return ''
  return v.map(authorName).join('; ')
}

export function fieldByRole(data: ProjectData, role: string): FieldDef | undefined {
  return data.fields.find((f) => f.role === role)
}

export function optionName(data: ProjectData, id: FieldValue | undefined): string {
  if (typeof id !== 'string') return ''
  return data.options.find((o) => o.id === id)?.name ?? ''
}

export function optionsFor(data: ProjectData, listKey: string): OptionItem[] {
  return data.options.filter((o) => o.list_key === listKey)
}

export function sourceTitle(data: ProjectData, s: Source): string {
  const f = fieldByRole(data, 'title')
  const t = f ? s.values[f.id] : null
  if (typeof t === 'string' && t.trim()) return t
  const file = data.files.find((x) => x.source_id === s.id)
  return file ? `Sem título — ${file.original_name}` : 'Fonte sem título'
}

/** Identificação curta: "Costa (2026)", "Lima e Souza (2026)", "Lima et al. (2026)". */
export function sourceShortLabel(data: ProjectData, s: Source): string {
  const fa = fieldByRole(data, 'authors')
  const fd = fieldByRole(data, 'pub_date')
  const authors = fa ? s.values[fa.id] : null
  const date = fd ? s.values[fd.id] : null
  let who = ''
  if (isAuthors(authors) && authors.length > 0) {
    const fam = (a: Author): string => (a.org ? a.family : a.family || a.given)
    if (authors.length === 1) who = fam(authors[0])
    else if (authors.length === 2) who = `${fam(authors[0])} e ${fam(authors[1])}`
    else who = `${fam(authors[0])} et al.`
  }
  const year = isDate(date) && date.y ? String(date.y) : 's.d.'
  return who ? `${who} (${year})` : year === 's.d.' ? '' : `(${year})`
}

export function fileOf(data: ProjectData, sourceId: string): SourceFile | undefined {
  return data.files.find((f) => f.source_id === sourceId)
}

export function excerptText(e: Excerpt): string {
  return e.text_corrected ?? e.text_extracted
}

export function pageLabel(e: Excerpt): string {
  if (e.printed_page) return `p. ${e.printed_page}`
  if (e.page_start == null) return ''
  if (e.page_end != null && e.page_end !== e.page_start) return `p. ${e.page_start}-${e.page_end}`
  return `p. ${e.page_start}`
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function tint(hex: string | undefined, alpha: number): string {
  if (!hex) return 'transparent'
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Mistura a cor com branco (para fundos de tabela legíveis mesmo com cores fortes). */
export function softTint(hex: string | undefined, amount: number): string {
  if (!hex) return 'transparent'
  const [r, g, b] = hexToRgb(hex)
  const mix = (c: number): number => Math.round(255 - (255 - c) * amount)
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`
}

/** Cor de texto (preto ou branco) com melhor contraste sobre o fundo (WCAG). */
export function contrastText(hex: string | undefined): string {
  if (!hex) return '#1d1d1f'
  const lum = hexToRgb(hex)
    .map((c) => c / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)))
  const L = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2]
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#1d1d1f' : '#ffffff'
}

export function cleanError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  return msg.replace(/^Error invoking remote method 'api': (Error: )?/, '')
}

const refCache = new WeakMap<Source, { fields: FieldDef[]; options: OptionItem[]; ref: Reference }>()

/** Referência ABNT calculada (com cache por versão dos dados). */
export function referenceFor(data: ProjectData, s: Source): Reference {
  const c = refCache.get(s)
  if (c && c.fields === data.fields && c.options === data.options) return c.ref
  const ref = referenceOf(data.fields, data.options, s)
  refCache.set(s, { fields: data.fields, options: data.options, ref })
  return ref
}

/** Nomes visíveis dos campos pendentes (usa o nome que a usuária deu ao campo). */
export function pendingNames(data: ProjectData, ref: Reference): string[] {
  const names = ref.pending.map((k: keyof BiblioData) => data.fields.find((f) => f.role === k)?.name ?? k)
  if (!ref.type) names.unshift('Tipo de fonte (ou modelo do tipo)')
  return names
}

/** Mistura a cor com branco e devolve em #rrggbb (para planilhas). */
export function mixHex(hex: string | undefined, amount: number): string | undefined {
  if (!hex) return undefined
  const [r, g, b] = hexToRgb(hex)
  const mix = (c: number): string => Math.round(255 - (255 - c) * amount).toString(16).padStart(2, '0')
  return `#${mix(r)}${mix(g)}${mix(b)}`
}
