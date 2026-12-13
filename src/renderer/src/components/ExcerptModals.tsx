import { useState, type ReactNode } from 'react'
import type { Anchor, ProjectData } from '@shared/types'
import { useStore } from '../store'
import { Icon, Modal } from './common'
import { SelectInput } from './editors'
import { optionsFor, sourceTitle } from '../util'

function CategoryPicker(props: {
  data: ProjectData
  primary: string
  others: string[]
  onChange: (primary: string, others: string[]) => void
}): ReactNode {
  const { data } = props
  const colorOf = (id: string | null): string | undefined => data.colors.find((c) => c.id === id)?.hex
  return (
    <div className="cat-picker">
      <label className="form-label">Categoria principal</label>
      <div className="cat-options">
        {data.categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`cat-option ${props.primary === c.id ? 'selected' : ''}`}
            onClick={() => props.onChange(c.id, props.others.filter((o) => o !== c.id))}
          >
            <span className="swatch" style={{ background: colorOf(c.color_id) }} />
            {c.name}
          </button>
        ))}
      </div>
      <details className="other-cats" open={props.others.length > 0}>
        <summary>Também relacionar a outras categorias (opcional)</summary>
        <p className="muted small">
          O trecho continua sendo um só: aparece em cada categoria escolhida, com os mesmos comentários.
        </p>
        <div className="cat-options">
          {data.categories
            .filter((c) => c.id !== props.primary)
            .map((c) => {
              const on = props.others.includes(c.id)
              return (
                <label key={c.id} className={`cat-option ${on ? 'selected' : ''}`}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) =>
                      props.onChange(
                        props.primary,
                        e.target.checked ? [...props.others, c.id] : props.others.filter((o) => o !== c.id)
                      )
                    }
                  />
                  <span className="swatch" style={{ background: colorOf(c.color_id) }} />
                  {c.name}
                </label>
              )
            })}
        </div>
      </details>
    </div>
  )
}

/** Registro manual de trecho (enquanto o leitor de PDF não existe, e para PDFs sem texto selecionável). */
export function NewExcerptModal(props: {
  sourceId: string
  onClose: () => void
  /** Quando vem de uma área marcada no PDF. */
  fileId?: string
  anchor?: Anchor
  initialCategoryId?: string
  initialOthers?: string[]
}): ReactNode {
  const data = useStore((s) => s.data)!
  const createExcerpt = useStore((s) => s.createExcerpt)
  const source = data.sources.find((s) => s.id === props.sourceId)
  const visible = data.categories.filter((c) => !c.hidden)
  const [primary, setPrimary] = useState(props.initialCategoryId ?? visible[0]?.id ?? data.categories[0]?.id ?? '')
  const areaPage = props.anchor ? Math.min(...props.anchor.rects.map((r) => r.p)) : null
  const [others, setOthers] = useState<string[]>(props.initialOthers ?? [])
  const [page, setPage] = useState(areaPage ? String(areaPage) : '')
  const [printed, setPrinted] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const canSave = text.trim().length > 0 && primary
  const save = async (): Promise<void> => {
    if (!canSave) return
    setBusy(true)
    const created = await createExcerpt({
      source_id: props.sourceId,
      category_ids: [primary, ...others],
      page_start: page ? Number(page) : null,
      printed_page: printed.trim() || null,
      text: text.trim(),
      is_manual: true,
      source_file_id: props.fileId ?? null,
      anchor: props.anchor ? { ...props.anchor, exact: text.trim() } : null
    })
    setBusy(false)
    if (created) {
      useStore.setState({ focusExcerptId: created.id })
      props.onClose()
    }
  }

  return (
    <Modal
      title={props.anchor ? 'Trecho de área marcada (transcrição manual)' : 'Novo trecho (inserção manual)'}
      onClose={props.onClose}
      width={640}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={!canSave || busy} onClick={() => void save()}>
            Adicionar trecho
          </button>
        </>
      }
    >
      <p className="muted small">
        Fonte: <strong>{source ? sourceTitle(data, source) : ''}</strong>. O trecho fica identificado como inserção manual
        {props.anchor ? ', ligado à área marcada no PDF.' : '.'}
      </p>
      <CategoryPicker
        data={data}
        primary={primary}
        others={others}
        onChange={(p, o) => {
          setPrimary(p)
          setOthers(o)
        }}
      />
      <div className="form-row">
        <div>
          <label className="form-label">Página do arquivo</label>
          <input className="form-input" type="number" min={1} value={page} onChange={(e) => setPage(e.target.value)} />
        </div>
        <div>
          <label className="form-label">Página impressa (se diferente)</label>
          <input
            className="form-input"
            placeholder="ex.: 145"
            value={printed}
            onChange={(e) => setPrinted(e.target.value)}
          />
        </div>
      </div>
      <label className="form-label">Texto do trecho (transcrição literal)</label>
      <textarea className="form-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
    </Modal>
  )
}

export function ExcerptModal(props: { excerptId: string; onClose: () => void }): ReactNode {
  const data = useStore((s) => s.data)!
  const update = useStore((s) => s.updateExcerpt)
  const setCats = useStore((s) => s.setExcerptCategories)
  const confirm = useStore((s) => s.confirm)
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  const showToast = useStore((s) => s.showToast)
  const ex = data.excerpts.find((e) => e.id === props.excerptId)
  const [correcting, setCorrecting] = useState(false)
  const [correction, setCorrection] = useState(ex?.text_corrected ?? ex?.text_extracted ?? '')
  if (!ex) return null
  const source = data.sources.find((s) => s.id === ex.source_id)
  const fileId = ex.source_file_id ?? data.files.find((f) => f.source_id === ex.source_id)?.id ?? null
  const hasMark = data.highlights.some((h) => h.excerpt_id === ex.id)
  const primary = ex.primary_category_id ?? ex.category_ids[0] ?? ''
  const others = ex.category_ids.filter((c) => c !== primary)

  const remove = async (): Promise<void> => {
    const n = ex.category_ids.length
    const ok = await confirm({
      title: 'Excluir trecho',
      message:
        `O trecho e seus comentários, síntese, nota e objetivo vão para a lixeira` +
        (n > 1 ? `, saindo das ${n} categorias em que aparece` : '') +
        '. Você pode restaurá-lo em Configurações → Lixeira.',
      confirmLabel: 'Mover para a lixeira',
      danger: true
    })
    if (!ok) return
    const done = await persist(() => window.api.deleteExcerpt(ex.id))
    if (done) {
      props.onClose()
      await reload()
      showToast('Trecho movido para a lixeira.')
    }
  }

  return (
    <Modal
      title="Trecho"
      onClose={props.onClose}
      width={760}
      footer={
        <>
          <button className="btn danger ghost" onClick={() => void remove()}>
            <Icon name="trash" /> Excluir trecho
          </button>
          <span className="spacer" />
          {fileId && (
            <button
              className="btn"
              onClick={() => {
                props.onClose()
                useStore.getState().openInReader(fileId, ex.id)
              }}
            >
              Abrir no PDF
            </button>
          )}
          <button className="btn primary" onClick={props.onClose}>
            Concluir
          </button>
        </>
      }
    >
      <p className="muted small">
        Fonte: <strong>{source ? sourceTitle(data, source) : ''}</strong>
        {ex.is_manual && ' · inserção manual'}
        {ex.anchor && !hasMark && ' · sem marcação ativa no PDF'}
      </p>

      <div className="excerpt-original">
        <div className="form-label">
          Texto da fonte {ex.text_corrected != null ? '(transcrição corrigida)' : '(como foi capturado)'}
        </div>
        {correcting ? (
          <>
            <textarea className="form-input" rows={5} value={correction} onChange={(e) => setCorrection(e.target.value)} />
            <div className="row-actions">
              <button className="btn small" onClick={() => setCorrecting(false)}>
                Cancelar
              </button>
              <button
                className="btn small primary"
                onClick={() => {
                  const v = correction.trim()
                  update(ex.id, { text_corrected: v && v !== ex.text_extracted ? v : null })
                  setCorrecting(false)
                }}
              >
                Salvar correção
              </button>
            </div>
          </>
        ) : (
          <blockquote>{ex.text_corrected ?? ex.text_extracted}</blockquote>
        )}
        {ex.text_corrected != null && !correcting && (
          <details className="muted small">
            <summary>Ver texto originalmente capturado</summary>
            <blockquote className="original">{ex.text_extracted}</blockquote>
            <button className="btn small" onClick={() => update(ex.id, { text_corrected: null })}>
              Voltar ao texto original
            </button>
          </details>
        )}
        {!correcting && (
          <button className="link-btn" onClick={() => setCorrecting(true)}>
            Corrigir transcrição (o original fica guardado)
          </button>
        )}
      </div>

      <div className="form-row">
        <div>
          <label className="form-label">Página do arquivo</label>
          <input
            className="form-input"
            type="number"
            min={1}
            defaultValue={ex.page_start ?? ''}
            onBlur={(e) => {
              const v = e.target.value ? Number(e.target.value) : null
              if (v !== ex.page_start) update(ex.id, { page_start: v, page_end: v })
            }}
          />
        </div>
        <div>
          <label className="form-label">Página impressa (para citar)</label>
          <input
            className="form-input"
            defaultValue={ex.printed_page ?? ''}
            onBlur={(e) => {
              const v = e.target.value.trim() || null
              if (v !== ex.printed_page) update(ex.id, { printed_page: v })
            }}
          />
        </div>
        <div>
          <label className="form-label">Objetivo específico</label>
          <SelectInput
            className="form-select"
            value={ex.objective_id}
            options={optionsFor(data, 'objectives')}
            onChange={(v) => update(ex.id, { objective_id: v })}
          />
        </div>
      </div>

      <CategoryPicker data={data} primary={primary} others={others} onChange={(p, o) => setCats(ex.id, [p, ...o])} />

      {(
        [
          ['comment', 'Comentários'],
          ['synthesis', 'Síntese'],
          ['cross_note', 'Nota de análise entre fontes']
        ] as const
      ).map(([key, label]) => (
        <div key={key}>
          <label className="form-label">{label}</label>
          <textarea
            className="form-input"
            rows={3}
            defaultValue={ex[key]}
            onBlur={(e) => e.target.value !== ex[key] && update(ex.id, { [key]: e.target.value })}
          />
        </div>
      ))}
    </Modal>
  )
}
