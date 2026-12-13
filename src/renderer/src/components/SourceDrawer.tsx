import { useEffect, type ReactNode } from 'react'
import { useStore } from '../store'
import { Icon } from './common'
import { FieldValueEditor } from './editors'
import { fileOf, sourceShortLabel, sourceTitle } from '../util'
import { attachPdfToSource } from '../pdfActions'
import { BIBLIO_ROLES } from '@shared/types'
import { DoiImport, ReferenceBox } from './Reference'

/** Ficha completa da fonte: todos os campos gerais, inclusive os ocultos na tabela. */
export function SourceDrawer(props: { sourceId: string; onClose: () => void; showGoToReview?: boolean }): ReactNode {
  const data = useStore((s) => s.data)!
  const setValue = useStore((s) => s.setSourceValue)
  const confirm = useStore((s) => s.confirm)
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  const showToast = useStore((s) => s.showToast)
  const openInReview = useStore((s) => s.openSourceInReview)
  const source = data.sources.find((s) => s.id === props.sourceId)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') props.onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [props])

  if (!source) return null
  const fields = data.fields.filter((f) => f.level === 'source')
  const count = data.excerpts.filter((e) => e.source_id === source.id).length

  const remove = async (): Promise<void> => {
    const ok = await confirm({
      title: 'Excluir fonte',
      message: `“${sourceTitle(data, source)}” e ${count === 1 ? 'seu trecho' : `seus ${count} trechos`} vão para a lixeira, com comentários e análises. Você pode restaurar tudo em Configurações → Lixeira.`,
      confirmLabel: 'Mover para a lixeira',
      danger: true
    })
    if (!ok) return
    if (await persist(() => window.api.deleteSource(source.id))) {
      props.onClose()
      await reload()
      showToast('Fonte movida para a lixeira.')
    }
  }

  return (
    <div className="drawer-overlay" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <aside className="drawer" aria-label="Ficha da fonte">
        <div className="drawer-head">
          <div>
            <div className="muted small">Ficha da fonte {sourceShortLabel(data, source) && `· ${sourceShortLabel(data, source)}`}</div>
            <h2>{sourceTitle(data, source)}</h2>
          </div>
          <button className="icon-btn" onClick={props.onClose} aria-label="Fechar">
            <Icon name="close" />
          </button>
        </div>
        <div className="drawer-body">
          <div className="file-box">
            {fileOf(data, source.id) ? (
              <>
                <Icon name="drafts" size={18} />
                <div className="grow">
                  <strong className="small">{fileOf(data, source.id)!.original_name}</strong>
                  <div className="muted small">
                    {fileOf(data, source.id)!.page_count ? `${fileOf(data, source.id)!.page_count} páginas · ` : ''}
                    {(fileOf(data, source.id)!.size / 1024 / 1024).toFixed(1)} MB
                  </div>
                </div>
                <button
                  className="btn small primary"
                  onClick={() => {
                    props.onClose()
                    useStore.getState().openInReader(fileOf(data, source.id)!.id)
                  }}
                >
                  Abrir para leitura
                </button>
              </>
            ) : (
              <>
                <span className="muted small grow">Sem PDF. A fonte pode ficar assim; anexe quando tiver o arquivo.</span>
                <button className="btn small" onClick={() => void attachPdfToSource(source.id)}>
                  <Icon name="plus" size={13} /> Anexar PDF…
                </button>
              </>
            )}
          </div>
          <ReferenceBox source={source} />
          <DoiImport source={source} key={source.id} />
          {fields.filter((f) => f.role !== 'reference').map((f) => (
            <div className="form-field" key={f.id}>
              <label className="form-label">
                {f.name}
                {f.hidden && <span className="tag subtle">oculto na tabela</span>}
                {f.role && BIBLIO_ROLES.includes(f.role) && <span className="tag">usado na referência</span>}
                {source.origins[f.id] && (
                  <span className="tag imported" title="Preenchido automaticamente; editar transforma em valor manual">
                    importado ({source.origins[f.id] === 'doi' ? 'DOI' : 'PDF'})
                  </span>
                )}
              </label>
              <FieldValueEditor
                field={f}
                value={source.values[f.id]}
                data={data}
                onChange={(v) => setValue(source.id, f.id, v)}
              />
            </div>
          ))}
        </div>
        <div className="drawer-foot">
          <button className="btn danger ghost" onClick={() => void remove()}>
            <Icon name="trash" /> Excluir fonte
          </button>
          <span className="spacer" />
          {props.showGoToReview && (
            <button
              className="btn"
              onClick={() => {
                props.onClose()
                openInReview(source.id)
              }}
            >
              Ver na revisão
            </button>
          )}
          <button className="btn primary" onClick={props.onClose}>
            Concluir
          </button>
        </div>
      </aside>
    </div>
  )
}
