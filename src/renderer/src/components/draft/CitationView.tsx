import { useState, type ReactNode } from 'react'
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { useStore } from '../../store'
import type { CitationAttrs } from './extensions'
import { currentCitation } from './citations'

const KIND_LABEL = { literal: 'Citação literal', sintese: 'Síntese', comentario: 'Comentário' }

/** Trecho citado no rascunho: mostra a origem e avisa se o registro mudou depois da inserção. */
export function CitationView(props: NodeViewProps): ReactNode {
  const a = props.node.attrs as CitationAttrs
  const data = useStore((s) => s.data)
  const openInReader = useStore((s) => s.openInReader)
  const [open, setOpen] = useState(false)
  const now = data ? currentCitation(data, a.excerptId, a.kind) : null
  const missing = !now
  const changed = !!now && (now.text !== a.text || now.cite !== a.cite)
  const excerpt = data?.excerpts.find((e) => e.id === a.excerptId)

  return (
    <NodeViewWrapper as="span" className={`cit cit-${a.kind} ${props.selected ? 'selected' : ''}`} data-excerpt-id={a.excerptId} data-drag-handle>
      {a.kind === 'literal' ? <>“{a.text}”</> : a.kind === 'comentario' ? <>{a.text}</> : <>{a.text}</>}{' '}
      <button
        type="button"
        className={`cit-origin ${changed || missing ? 'warn' : ''}`}
        contentEditable={false}
        onClick={() => setOpen((v) => !v)}
        title={`${KIND_LABEL[a.kind]} · ${a.cite}${changed ? ' · a origem mudou depois da inserção' : ''}${missing ? ' · o trecho de origem foi excluído' : ''}`}
      >
        {a.kind === 'comentario' ? `comentário · ${a.cite}` : `(${a.cite})`}
        {(changed || missing) && ' ⚠'}
      </button>
      {open && (
        <span className="cit-pop" contentEditable={false}>
          <span className="cit-pop-title">{KIND_LABEL[a.kind]}</span>
          {missing && <span className="small">O trecho de origem está na lixeira ou foi excluído. O texto inserido continua aqui.</span>}
          {changed && now && (
            <>
              <span className="small">O registro de origem mudou depois da inserção. Texto atual:</span>
              <span className="cit-now">{now.text || '(vazio)'} ({now.cite})</span>
              <span className="row">
                <button
                  type="button"
                  className="btn tiny primary"
                  onClick={() => {
                    props.updateAttributes({ text: now.text, cite: now.cite })
                    setOpen(false)
                  }}
                >
                  Atualizar para o texto atual
                </button>
                <button type="button" className="btn tiny" onClick={() => setOpen(false)}>
                  Manter como está
                </button>
              </span>
            </>
          )}
          {!changed && !missing && <span className="small">Igual ao registro de origem.</span>}
          {excerpt?.source_file_id && (
            <button type="button" className="link-btn small" onClick={() => openInReader(excerpt.source_file_id!, excerpt.id)}>
              Abrir a passagem no PDF
            </button>
          )}
        </span>
      )}
    </NodeViewWrapper>
  )
}
