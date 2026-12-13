import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { PdfSearchHit } from '@shared/types'
import { useStore } from '../store'
import { Icon, Modal } from './common'
import { indexFile } from './pdf/pdfjs'
import { cleanError, sourceShortLabel, sourceTitle } from '../util'

/** Busca no texto integral dos PDFs — separada da busca nos registros (tabela). */
export function PdfSearchButton(): ReactNode {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="btn small" onClick={() => setOpen(true)} title="Buscar palavras dentro dos PDFs do projeto">
        <Icon name="search" size={14} /> Buscar nos PDFs
      </button>
      {open && <PdfSearchModal onClose={() => setOpen(false)} />}
    </>
  )
}

export function PdfSearchModal(props: { onClose: () => void }): ReactNode {
  const data = useStore((s) => s.data)!
  const openInReader = useStore((s) => s.openInReader)
  const reload = useStore((s) => s.reload)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<PdfSearchHit[] | null>(null)
  const [indexing, setIndexing] = useState<{ done: number; total: number; error?: string } | null>(null)
  const cancel = useRef(false)
  const pending = data.files.filter((f) => f.page_count == null || f.indexed_pages < f.page_count)

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) {
      setHits(null)
      return
    }
    let alive = true
    const t = window.setTimeout(() => {
      void window.api.searchPdfText(data.project.id, term).then((h) => alive && setHits(h))
    }, 250)
    return () => {
      alive = false
      window.clearTimeout(t)
    }
  }, [q, data.project.id, indexing?.done])

  useEffect(() => () => void (cancel.current = true), [])

  const prepare = async (): Promise<void> => {
    cancel.current = false
    const list = pending
    setIndexing({ done: 0, total: list.length })
    let done = 0
    const errors: string[] = []
    for (const f of list) {
      if (cancel.current) break
      try {
        await indexFile(f.id, () => cancel.current)
      } catch (err) {
        errors.push(`${f.original_name}: ${cleanError(err)}`)
      }
      done++
      setIndexing({ done, total: list.length })
    }
    await reload()
    setIndexing(errors.length ? { done, total: list.length, error: errors.join('; ') } : null)
  }

  const groups = useMemo(() => {
    const m = new Map<string, PdfSearchHit[]>()
    for (const h of hits ?? []) {
      if (!m.has(h.file_id)) m.set(h.file_id, [])
      m.get(h.file_id)!.push(h)
    }
    return [...m.entries()]
  }, [hits])

  return (
    <Modal title="Buscar no texto dos PDFs" onClose={props.onClose} width={760}>
      <p className="muted small" style={{ marginTop: 0 }}>
        Procura dentro do texto dos arquivos (inclusive páginas reconhecidas por OCR). É diferente da busca da tabela, que procura nos
        seus registros (títulos, trechos, comentários, sínteses e notas). Acentos são ignorados.
      </p>
      <div className="search-box big">
        <Icon name="search" size={15} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Palavras a procurar nos PDFs" aria-label="Palavras a procurar nos PDFs" />
      </div>
      {indexing ? (
        <div className="index-note">
          {indexing.error ? (
            <span className="danger-text small">Alguns arquivos não puderam ser preparados: {indexing.error}</span>
          ) : (
            <>
              <span className="spinner" /> Preparando os PDFs para a busca… {indexing.done} de {indexing.total}
              <button className="btn tiny" onClick={() => (cancel.current = true)}>
                Parar
              </button>
            </>
          )}
        </div>
      ) : (
        pending.length > 0 && (
          <div className="index-note">
            <Icon name="alert" size={13} /> {pending.length} PDF(s) ainda não foram preparados para a busca (isso acontece sozinho ao abrir
            cada um no leitor).
            <button className="btn tiny primary" onClick={() => void prepare()}>
              Preparar todos agora
            </button>
          </div>
        )
      )}
      <div className="pdf-hits">
        {hits === null ? (
          <p className="muted small">Digite pelo menos 2 letras.</p>
        ) : hits.length === 0 ? (
          <p className="muted small">Nada encontrado nos PDFs preparados.</p>
        ) : (
          <>
            <p className="muted small">
              {hits.length >= 500 ? 'Mais de 500' : hits.length} página(s) em {groups.length} arquivo(s)
            </p>
            {groups.map(([fileId, list]) => {
              const f = data.files.find((x) => x.id === fileId)
              const s = data.sources.find((x) => x.id === list[0].source_id)
              return (
                <div className="hit-group" key={fileId}>
                  <div className="hit-source">
                    <strong>{s ? sourceTitle(data, s) : f?.original_name}</strong>
                    {s && sourceShortLabel(data, s) && <span className="muted small"> · {sourceShortLabel(data, s)}</span>}
                  </div>
                  {list.map((h) => (
                    <button
                      key={h.page}
                      className="hit-row"
                      onClick={() => {
                        openInReader(h.file_id, undefined, { page: h.page, term: q.trim() })
                        props.onClose()
                      }}
                    >
                      <span className="badge">p. {h.page}</span>
                      {h.origin === 'ocr' && <span className="badge subtle">OCR</span>}
                      <span className="hit-snippet">
                        <Snippet s={h.snippet} />
                      </span>
                    </button>
                  ))}
                </div>
              )
            })}
          </>
        )}
      </div>
    </Modal>
  )
}

function Snippet(props: { s: string }): ReactNode {
  const parts = props.s.replace(/\s+/g, ' ').split(/(⟦[^⟧]*⟧)/)
  return (
    <>
      {parts.map((p, i) => (p.startsWith('⟦') ? <mark key={i}>{p.slice(1, -1)}</mark> : <span key={i}>{p}</span>))}
    </>
  )
}
