// Formatador de referências ABNT (NBR 6023). Função pura: recebe os dados da fonte já separados
// por função e devolve a referência em partes (com negrito) + a lista de pendências.
// Nunca inventa dados: o que falta vira pendência; as convenções da norma para ausência
// ([S. l.], [s. n.], [s. d.]) são usadas e também apontadas como pendência.
import type { Author, FieldDef, FieldValue, OptionItem, PartialDate, Source } from './types'

export type RefTypeKey =
  | 'artigo_online'
  | 'artigo_impresso'
  | 'livro'
  | 'capitulo'
  | 'relatorio'
  | 'pagina_web'
  | 'doc_oficial'
  | 'noticia'
  | 'video'

export const REF_TYPES: { key: RefTypeKey; label: string }[] = [
  { key: 'artigo_online', label: 'Artigo científico on-line' },
  { key: 'artigo_impresso', label: 'Artigo científico impresso' },
  { key: 'livro', label: 'Livro' },
  { key: 'capitulo', label: 'Capítulo de livro' },
  { key: 'relatorio', label: 'Relatório' },
  { key: 'pagina_web', label: 'Página da internet' },
  { key: 'doc_oficial', label: 'Documento oficial on-line' },
  { key: 'noticia', label: 'Notícia on-line' },
  { key: 'video', label: 'Vídeo' }
]

export const ABNT_LABEL = 'ABNT NBR 6023 (regras gerais de 2018)'

export interface BiblioData {
  title?: string
  subtitle?: string
  authors?: Author[]
  journal?: string
  publisher?: string
  place?: string
  volume?: string
  issue?: string
  edition?: string
  pages?: string
  pub_date?: PartialDate
  jurisdiction?: string
  organ?: string
  subdivision?: string
  link?: string
  doi?: string
  access_date?: PartialDate
  container_title?: string
  container_authors?: Author[]
  extent?: string
}

export interface RefSegment {
  t: string
  b?: boolean
}

export interface Reference {
  segments: RefSegment[]
  text: string
  /** Nomes dos dados que faltam para este tipo (o nome visível é resolvido pela interface). */
  pending: (keyof BiblioData)[]
  type: RefTypeKey | null
  /** Referência escrita à mão (alternativa à calculada). */
  manual?: boolean
  /** Só na manual: os dados da fonte mudaram depois que ela foi escrita. */
  stale?: boolean
  /** Só na manual: a referência calculada atual. */
  computed?: Reference
}

export const MONTHS_ABNT = ['jan.', 'fev.', 'mar.', 'abr.', 'maio', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.']

const clean = (s: string | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim()
const stripEnd = (s: string): string => s.replace(/[\s.]+$/, '')

/** Primeira palavra em maiúsculas (entrada pelo título, sem autoria). */
function upperFirstWord(title: string): string {
  const m = title.match(/^(\S+)(.*)$/s)
  if (!m) return title
  return m[1].toLocaleUpperCase('pt-BR') + m[2]
}

/** Entidade: primeiro nível em maiúsculas (BRASIL. Ministério da Saúde). */
function entityName(name: string): string {
  const parts = clean(name).split(/\.\s+/)
  parts[0] = parts[0].toLocaleUpperCase('pt-BR')
  return stripEnd(parts.join('. '))
}

function authorAbnt(a: Author): string {
  if (a.org) return entityName(a.family)
  const family = clean(a.family).toLocaleUpperCase('pt-BR')
  const given = clean(a.given)
  return stripEnd(given ? `${family}, ${given}` : family)
}

export function authorsAbnt(list: Author[] | undefined): string {
  return (list ?? []).filter((a) => clean(a.family) || clean(a.given)).map(authorAbnt).join('; ')
}

function authorsDirect(list: Author[] | undefined): string {
  const names = (list ?? [])
    .filter((a) => clean(a.family) || clean(a.given))
    .map((a) => (a.org ? clean(a.family) : [clean(a.given), clean(a.family)].filter(Boolean).join(' ')))
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`
}

export function dateAbnt(d: PartialDate | undefined): string {
  if (!d) return ''
  const parts: string[] = []
  if (d.d && d.m) parts.push(String(d.d))
  if (d.m) parts.push(MONTHS_ABNT[d.m - 1])
  if (d.y) parts.push(String(d.y))
  return parts.join(' ')
}

function hasYear(d: PartialDate | undefined): boolean {
  return !!d?.y
}

function edition(e: string | undefined): string {
  const v = clean(e)
  if (!v || /^1(ª|a|\.)?(\s*ed\.?)?$/i.test(v)) return ''
  if (/ed\.?$/i.test(v)) return v.endsWith('.') ? v : `${v}.`
  const n = v.match(/^(\d+)/)
  return n ? `${n[1]}. ed.` : v
}

function pagesRange(p: string | undefined): string {
  const v = clean(p).replace(/[–—]/g, '-')
  if (!v) return ''
  if (/^p\.?\s/i.test(v)) return v
  return `p. ${v.replace(/\s*-\s*/, '-')}`
}

function doiValue(d: string | undefined): string {
  return clean(d).replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '')
}

class Builder {
  segs: RefSegment[] = []
  add(t: string, b = false): this {
    if (!t) return this
    const last = this.segs[this.segs.length - 1]
    if (last && !!last.b === b) last.t += t
    else this.segs.push(b ? { t, b } : { t })
    return this
  }
  /** Termina o elemento com ponto (sem duplicar) e espaço. */
  dot(): this {
    const last = this.segs[this.segs.length - 1]
    if (!last) return this
    // O ponto sai sempre sem negrito.
    if (/[.?!]$/.test(last.t.trimEnd())) {
      last.t = last.t.trimEnd()
      this.add(' ')
    } else this.add('. ')
    return this
  }
  build(): RefSegment[] {
    const out = this.segs.map((s) => ({ ...s }))
    const last = out[out.length - 1]
    if (last) last.t = last.t.trimEnd()
    return out.filter((s) => s.t)
  }
}

export function formatReference(data: BiblioData, type: RefTypeKey | null): Reference {
  const pending: (keyof BiblioData)[] = []
  const need = (k: keyof BiblioData, ok: boolean): void => {
    if (!ok && !pending.includes(k)) pending.push(k)
  }
  const t = type ?? 'artigo_online'
  const b = new Builder()
  const title = stripEnd(clean(data.title))
  const subtitle = stripEnd(clean(data.subtitle))
  const authors = authorsAbnt(data.authors)
  const place = clean(data.place)
  const publisher = clean(data.publisher)
  const year = data.pub_date?.y ? String(data.pub_date.y) : ''
  const online = t === 'artigo_online' || t === 'pagina_web' || t === 'doc_oficial' || t === 'noticia' || t === 'video'
  const link = clean(data.link)

  need('title', !!title)

  // ---- Entrada (autoria, entidade ou título)
  let entryByTitle = false
  if (authors) {
    b.add(authors).dot()
  } else if (t === 'doc_oficial' && (clean(data.jurisdiction) || clean(data.organ))) {
    const parts = [clean(data.jurisdiction), clean(data.organ), clean(data.subdivision)].filter(Boolean)
    parts[0] = parts[0].toLocaleUpperCase('pt-BR')
    b.add(parts.map(stripEnd).join('. ')).dot()
  } else if (t === 'video') {
    entryByTitle = true
  } else {
    entryByTitle = true
    need('authors', false)
  }
  if (t === 'video') entryByTitle = true

  // ---- Título
  const boldTitle = !entryByTitle && (t === 'livro' || t === 'relatorio' || t === 'pagina_web' || t === 'doc_oficial')
  const titleText = entryByTitle ? upperFirstWord(title || '[Sem título]') : title || '[Sem título]'
  b.add(titleText, boldTitle)
  if (subtitle) b.add(`: ${subtitle}`)
  b.dot()

  if (t === 'video' && authors) {
    // No vídeo a entrada é pelo título; a responsabilidade vem depois.
    b.segs = []
    b.add(upperFirstWord(title || '[Sem título]'))
    if (subtitle) b.add(`: ${subtitle}`)
    b.dot().add(authorsDirect(data.authors)).dot()
  }

  const placePublisherYear = (requirePublisher: boolean): void => {
    need('place', !!place)
    if (requirePublisher) need('publisher', !!publisher)
    need('pub_date', hasYear(data.pub_date))
    const pl = place || '[S. l.]'
    const pub = publisher || (requirePublisher ? '[s. n.]' : '')
    const date = t === 'doc_oficial' || t === 'video' ? dateAbnt(data.pub_date) : year
    b.add(pub ? `${pl}: ${pub}, ${date || '[s. d.]'}` : `${pl}, ${date || '[s. d.]'}`).dot()
  }

  switch (t) {
    case 'artigo_online':
    case 'artigo_impresso': {
      const journal = stripEnd(clean(data.journal))
      need('journal', !!journal)
      need('pub_date', hasYear(data.pub_date))
      b.add(journal || '[Periódico não informado]', true)
      const parts = [
        place,
        clean(data.volume) && `v. ${clean(data.volume).replace(/^v\.\s*/i, '')}`,
        clean(data.issue) && `n. ${clean(data.issue).replace(/^n\.\s*/i, '')}`,
        pagesRange(data.pages),
        // Periódico: mês e ano (o dia só entra em notícias e documentos datados).
        dateAbnt(data.pub_date ? { y: data.pub_date.y, m: data.pub_date.m } : undefined) || '[s. d.]'
      ].filter(Boolean)
      b.add(`, ${parts.join(', ')}`).dot()
      break
    }
    case 'noticia': {
      const journal = stripEnd(clean(data.journal))
      need('journal', !!journal)
      need('pub_date', hasYear(data.pub_date))
      b.add(journal || '[Veículo não informado]', true)
      const parts = [place, dateAbnt(data.pub_date) || '[s. d.]', pagesRange(data.pages)].filter(Boolean)
      b.add(`, ${parts.join(', ')}`).dot()
      break
    }
    case 'livro':
    case 'relatorio': {
      const ed = edition(data.edition)
      if (ed) b.add(ed).dot()
      placePublisherYear(t === 'livro')
      if (clean(data.extent)) b.add(stripEnd(clean(data.extent))).dot()
      break
    }
    case 'capitulo': {
      const book = stripEnd(clean(data.container_title))
      need('container_title', !!book)
      const orgs = authorsAbnt(data.container_authors)
      b.add('In: ')
      if (orgs) b.add(`${orgs} (org.)`).dot()
      b.add(book || '[Título do livro não informado]', true).dot()
      const ed = edition(data.edition)
      if (ed) b.add(ed).dot()
      placePublisherYear(true)
      need('pages', !!clean(data.pages))
      if (clean(data.pages)) b.add(pagesRange(data.pages)).dot()
      break
    }
    case 'pagina_web': {
      need('pub_date', hasYear(data.pub_date))
      b.add(`${place || '[S. l.]'}, ${dateAbnt(data.pub_date) || '[s. d.]'}`).dot()
      break
    }
    case 'doc_oficial': {
      placePublisherYear(false)
      if (clean(data.extent)) b.add(stripEnd(clean(data.extent))).dot()
      break
    }
    case 'video': {
      placePublisherYear(false)
      if (clean(data.extent)) b.add(stripEnd(clean(data.extent))).dot()
      break
    }
  }

  const doi = doiValue(data.doi)
  if (doi) b.add(`DOI: ${doi}`).dot()
  if (online || link) {
    if (online) need('link', !!link)
    if (link) {
      b.add(`Disponível em: ${link}`).dot()
      need('access_date', hasYear(data.access_date))
      if (hasYear(data.access_date)) b.add(`Acesso em: ${dateAbnt(data.access_date)}`).dot()
    }
  }

  const segments = b.build()
  return { segments, text: segments.map((s) => s.t).join(''), pending, type }
}

// ---------------------------------------------------------------- Ligação com os dados do projeto

const ROLE_KEYS: (keyof BiblioData)[] = [
  'title',
  'subtitle',
  'authors',
  'journal',
  'publisher',
  'place',
  'volume',
  'issue',
  'edition',
  'pages',
  'pub_date',
  'jurisdiction',
  'organ',
  'subdivision',
  'link',
  'doi',
  'access_date',
  'container_title',
  'container_authors',
  'extent'
]

const isDateValue = (v: FieldValue | undefined): v is PartialDate => !!v && typeof v === 'object' && !Array.isArray(v)

export function biblioOf(fields: FieldDef[], source: Source): BiblioData {
  const out: BiblioData = {}
  for (const f of fields) {
    if (f.level !== 'source' || !f.role) continue
    const key = f.role as keyof BiblioData
    if (!ROLE_KEYS.includes(key)) continue
    const v = source.values[f.id]
    if (v == null) continue
    if (key === 'authors' || key === 'container_authors') {
      if (Array.isArray(v)) (out[key] as Author[]) = v
    } else if (key === 'pub_date' || key === 'access_date') {
      if (isDateValue(v)) out[key] = v
    } else if (typeof v === 'string') {
      ;(out as Record<string, string>)[key] = v
    }
  }
  return out
}

export function refTypeOf(fields: FieldDef[], options: OptionItem[], source: Source): RefTypeKey | null {
  const f = fields.find((x) => x.role === 'source_type')
  const v = f ? source.values[f.id] : null
  if (typeof v !== 'string') return null
  return (options.find((o) => o.id === v)?.tkey as RefTypeKey | null | undefined) ?? null
}

export function referenceOf(fields: FieldDef[], options: OptionItem[], source: Source): Reference {
  const computed = formatReference(biblioOf(fields, source), refTypeOf(fields, options, source))
  return source.ref_manual ? manualReference(source.ref_manual, source.ref_manual_base, computed) : computed
}

// ---------------------------------------------------------------- Referência manual

/** Referência escrita à mão. **texto** marca o negrito. Nada é calculado nem apontado como pendência. */
export function manualReference(text: string, base: string | null, computed: Reference): Reference {
  const segments: RefSegment[] = []
  const re = /\*\*(.+?)\*\*/g
  let last = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) segments.push({ t: text.slice(last, m.index) })
    segments.push({ t: m[1], b: true })
    last = m.index + m[0].length
  }
  if (last < text.length) segments.push({ t: text.slice(last) })
  return {
    segments,
    text: segments.map((s) => s.t).join(''),
    pending: [],
    type: computed.type,
    manual: true,
    stale: base !== null && base !== computed.text,
    computed
  }
}

/** Texto da calculada com **negrito**, para começar a referência manual a partir dela. */
export function referenceMarkup(r: Reference): string {
  return r.segments.map((s) => (s.b ? `**${s.t}**` : s.t)).join('')
}

// ---------------------------------------------------------------- Citação no texto (autor-data)

/** Parte de autoria da citação: COSTA; LIMA; SOUZA; LIMA et al.; BRASIL; INTELIGÊNCIA... */
export function citeAuthors(data: BiblioData): string {
  const list = (data.authors ?? []).filter((a) => clean(a.family) || clean(a.given))
  const one = (a: Author): string =>
    (a.org ? clean(a.family).split(/\.\s+/)[0] : clean(a.family) || clean(a.given)).toLocaleUpperCase('pt-BR')
  if (list.length >= 4) return `${one(list[0])} et al.`
  if (list.length) return list.map(one).join('; ')
  if (clean(data.jurisdiction)) return stripEnd(clean(data.jurisdiction)).toLocaleUpperCase('pt-BR')
  if (clean(data.organ)) return stripEnd(clean(data.organ)).toLocaleUpperCase('pt-BR')
  const first = clean(data.title).split(' ')[0]
  return first ? `${stripEnd(first).toLocaleUpperCase('pt-BR')}...` : '[S. a.]'
}

/** Conteúdo da citação sem parênteses: "COSTA, 2026, p. 4". */
export function citeText(data: BiblioData, page?: string): string {
  const year = data.pub_date?.y ? String(data.pub_date.y) : '[s. d.]'
  const p = clean(page)
  return `${citeAuthors(data)}, ${year}${p ? `, ${/^p\.\s/.test(p) ? p : `p. ${p}`}` : ''}`
}
