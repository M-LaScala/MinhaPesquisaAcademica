import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { Icon } from '../components/common'
import { PdfViewer } from '../components/pdf/PdfViewer'
import { ReviewView } from './ReviewView'
import { newSourceFromPdf } from '../pdfActions'
import { sourceShortLabel, sourceTitle } from '../util'

const SPLIT_KEY = 'minha-pesquisa:leitor-divisao'
const TABLE_KEY = 'minha-pesquisa:leitor-tabela'

export function ReaderView(props: { panelId: string; compact?: boolean }): ReactNode {
  const data = useStore((s) => s.data)!
  const readerFileId = useStore((s) => s.workspace.panels.find((p) => p.id === props.panelId)?.fileId ?? null)
  const setPanelFile = useStore((s) => s.setPanelFile)
  const openInReader = (fileId: string): void => setPanelFile(props.panelId, fileId)
  const [showTableSaved, setShowTable] = useState(() => localStorage.getItem(TABLE_KEY) !== '0')
  // Em painel estreito (área de trabalho com vários painéis) a tabela ao lado fica desligada.
  const showTable = showTableSaved && !props.compact
  const [split, setSplit] = useState(() => Number(localStorage.getItem(SPLIT_KEY)) || 0.5)
  const splitRef = useRef<HTMLDivElement>(null)

  const files = data.files
  const file = files.find((f) => f.id === readerFileId) ?? null

  useEffect(() => localStorage.setItem(TABLE_KEY, showTableSaved ? '1' : '0'), [showTableSaved])

  const startDrag = (e: React.MouseEvent): void => {
    e.preventDefault()
    const box = splitRef.current!.getBoundingClientRect()
    let last = split
    const onMove = (ev: MouseEvent): void => {
      last = Math.min(0.8, Math.max(0.25, (ev.clientX - box.left) / box.width))
      setSplit(last)
    }
    const onUp = (): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      localStorage.setItem(SPLIT_KEY, String(last))
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  if (!file) {
    return (
      <div className="page narrow">
        <div className="view-head">
          <div className="view-title">
            <Icon name="reader" size={18} />
            <h1>Leitura</h1>
          </div>
          <button
            className="btn primary"
            onClick={async () => {
              const r = await newSourceFromPdf()
              if (r) openInReader(r.fileId)
            }}
          >
            <Icon name="plus" /> Nova fonte a partir de PDF
          </button>
        </div>
        {files.length === 0 ? (
          <div className="card pad">
            <p>Nenhum PDF anexado neste projeto ainda.</p>
            <p className="muted small">
              Use “Nova fonte a partir de PDF” ou anexe um PDF a uma fonte existente na Biblioteca (botão Ficha → Anexar PDF).
            </p>
          </div>
        ) : (
          <div className="project-list">
            {files.map((f) => {
              const s = data.sources.find((x) => x.id === f.source_id)
              const n = data.excerpts.filter((e) => e.source_file_id === f.id).length
              return (
                <div className="project-card" key={f.id}>
                  <div className="project-name">
                    <strong>{s ? sourceTitle(data, s) : f.original_name}</strong>
                    <span className="muted small">
                      {s && sourceShortLabel(data, s) ? `${sourceShortLabel(data, s)} · ` : ''}
                      {f.page_count ? `${f.page_count} página(s) · ` : ''}
                      {n} trecho(s) marcados
                      {f.last_page && f.last_page > 1 ? ` · parou na página ${f.last_page}` : ''}
                    </span>
                  </div>
                  <button className="btn small primary" onClick={() => openInReader(f.id)}>
                    {f.last_page && f.last_page > 1 ? 'Continuar leitura' : 'Abrir'}
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className="reader-view"
      ref={splitRef}
      style={{ gridTemplateColumns: showTable ? `${split}fr 6px ${1 - split}fr` : '1fr' }}
    >
      <PdfViewer
        key={file.id}
        file={file}
        files={files}
        onSelectFile={(id) => openInReader(id)}
        showTable={showTable}
        canShowTable={!props.compact}
        onToggleTable={() => setShowTable((v) => !v)}
      />
      {showTable && (
        <>
          <div className="splitter" onMouseDown={startDrag} role="separator" aria-label="Ajustar divisão" />
          <div className="reader-side">
            <ReviewView embedded />
          </div>
        </>
      )}
    </div>
  )
}
