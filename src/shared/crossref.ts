// Converte a resposta da API do Crossref (works/{doi}) nos dados bibliográficos do app.
// Só copia o que veio na resposta: nada é completado por suposição.
import type { BiblioData, RefTypeKey } from './abnt'
import type { Author, PartialDate } from './types'

export interface DoiLookup {
  data: BiblioData
  type: RefTypeKey | null
}

interface CrossrefPerson {
  given?: string
  family?: string
  name?: string
}

interface CrossrefWork {
  DOI?: string
  URL?: string
  type?: string
  title?: string[]
  subtitle?: string[]
  'container-title'?: string[]
  author?: CrossrefPerson[]
  editor?: CrossrefPerson[]
  volume?: string
  issue?: string
  page?: string
  publisher?: string
  'publisher-location'?: string
  'edition-number'?: string
  issued?: { 'date-parts'?: (number | null)[][] }
  'published-print'?: { 'date-parts'?: (number | null)[][] }
  'published-online'?: { 'date-parts'?: (number | null)[][] }
}

const TYPE_MAP: Record<string, RefTypeKey> = {
  'journal-article': 'artigo_online',
  book: 'livro',
  monograph: 'livro',
  'edited-book': 'livro',
  'reference-book': 'livro',
  'book-chapter': 'capitulo',
  'book-section': 'capitulo',
  'book-part': 'capitulo',
  report: 'relatorio',
  'report-component': 'relatorio',
  'posted-content': 'pagina_web'
}

/** Remove marcação (JATS/HTML) e espaços extras dos textos do Crossref. */
export function plain(s: string | undefined): string {
  return (s ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function people(list: CrossrefPerson[] | undefined): Author[] | undefined {
  const out = (list ?? [])
    .map((p): Author | null => {
      if (p.family) return { family: plain(p.family), given: plain(p.given) }
      if (p.name) return { family: plain(p.name), given: '', org: true }
      return null
    })
    .filter((a): a is Author => !!a)
  return out.length ? out : undefined
}

function date(w: CrossrefWork): PartialDate | undefined {
  const parts =
    w['published-print']?.['date-parts']?.[0] ?? w.issued?.['date-parts']?.[0] ?? w['published-online']?.['date-parts']?.[0]
  if (!parts || !parts[0]) return undefined
  const d: PartialDate = { y: parts[0] }
  if (parts[1]) d.m = parts[1]
  if (parts[1] && parts[2]) d.d = parts[2]
  return d
}

export function normalizeDoi(input: string): string {
  const m = input.trim().match(/10\.\d{4,9}\/\S+/)
  return m ? m[0].replace(/[.,;)\]]+$/, '') : ''
}

export function fromCrossref(work: CrossrefWork): DoiLookup {
  const type = (work.type && TYPE_MAP[work.type]) || null
  const container = plain(work['container-title']?.[0])
  const data: BiblioData = {
    title: plain(work.title?.[0]) || undefined,
    subtitle: plain(work.subtitle?.[0]) || undefined,
    authors: people(work.author),
    volume: plain(work.volume) || undefined,
    issue: plain(work.issue) || undefined,
    pages: plain(work.page) || undefined,
    publisher: plain(work.publisher) || undefined,
    place: plain(work['publisher-location']) || undefined,
    edition: plain(work['edition-number']) || undefined,
    pub_date: date(work),
    doi: work.DOI ? work.DOI.toLowerCase() : undefined,
    link: work.URL || undefined
  }
  if (type === 'capitulo') {
    data.container_title = container || undefined
    data.container_authors = people(work.editor)
  } else if (container) {
    data.journal = container
  }
  // Artigos: a editora do periódico não entra na referência ABNT; evita confundir com "Editora".
  if (type === 'artigo_online') delete data.publisher
  for (const k of Object.keys(data) as (keyof BiblioData)[]) if (data[k] === undefined) delete data[k]
  return { data, type }
}
