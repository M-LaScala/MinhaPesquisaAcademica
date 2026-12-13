import { biblioOf, citeText } from '@shared/abnt'
import type { Excerpt, ProjectData } from '@shared/types'
import type { CitationAttrs, CitationKind } from './extensions'
import { excerptText, pageLabel } from '../../util'

export function kindText(e: Excerpt, kind: CitationKind): string {
  if (kind === 'literal') return excerptText(e)
  if (kind === 'sintese') return e.synthesis
  return e.comment
}

/** Como a citação ficaria hoje, a partir do registro de origem (null se o trecho não existe mais). */
export function currentCitation(data: ProjectData, excerptId: string, kind: CitationKind): { text: string; cite: string } | null {
  const e = data.excerpts.find((x) => x.id === excerptId)
  const s = e && data.sources.find((x) => x.id === e.source_id)
  if (!e || !s) return null
  // Síntese e comentário não citam página (são paráfrase/nota); a citação literal cita.
  const page = kind === 'literal' ? pageLabel(e) : ''
  return { text: kindText(e, kind), cite: citeText(biblioOf(data.fields, s), page) }
}

export function citationAttrs(data: ProjectData, e: Excerpt, kind: CitationKind): CitationAttrs {
  const c = currentCitation(data, e.id, kind)!
  return { excerptId: e.id, sourceId: e.source_id, kind, text: c.text, cite: c.cite }
}
