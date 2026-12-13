import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import type { Draft, DraftVersion } from '@shared/types'
import { useStore } from '../store'
import { updatePanel } from '../workspace'
import { Icon, Modal } from '../components/common'
import { Citation, ParagraphSpacing, citationDisplay, type CitationAttrs, type CitationKind } from '../components/draft/extensions'
import { citationAttrs, kindText } from '../components/draft/citations'
import { excerptMatchesText } from '../filters'
import { cleanError, excerptText, pageLabel, sourceShortLabel } from '../util'
import { fileSafe } from '../exporters'

/** Rascunhos do projeto. Cada painel pode ter um rascunho aberto. */
export function DraftsView(props: { panelId: string; compact?: boolean }): ReactNode {
  const data = useStore((s) => s.data)!
  const draftId = useStore((s) => s.workspace.panels.find((p) => p.id === props.panelId)?.draftId ?? null)
  const openDraft = useStore((s) => s.openDraft)
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  const confirm = useStore((s) => s.confirm)
  const showToast = useStore((s) => s.showToast)
  const drafts = data.drafts
  const current = drafts.find((d) => d.id === draftId) ?? null

  // Sem rascunho escolhido: abre o primeiro (se houver).
  useEffect(() => {
    if (current || !drafts.length) return
    const st = useStore.getState()
    st.setWorkspace(updatePanel(st.workspace, props.panelId, { draftId: drafts[0].id }))
  }, [current, drafts, props.panelId])

  const create = async (): Promise<void> => {
    let id: string | null = null
    const n = drafts.length + 1
    await persist(async () => {
      id = (await window.api.createDraft(data.project.id, n === 1 ? 'Anotações preliminares' : `Rascunho ${n}`)).id
    })
    await reload()
    if (id) openDraft(id, props.panelId)
  }

  const remove = async (id: string, name: string): Promise<void> => {
    const ok = await confirm({
      title: 'Excluir rascunho',
      message: `“${name}” vai para a lixeira (Configurações → Lixeira), com as versões guardadas. Você pode restaurar depois.`,
      confirmLabel: 'Mover para a lixeira',
      danger: true
    })
    if (!ok) return
    if (await persist(() => window.api.deleteDraft(id))) {
      await reload()
      showToast('Rascunho movido para a lixeira.')
    }
  }

  const list = (
    <>
      {drafts.map((d, i) => (
        <div key={d.id} className={`draft-item ${d.id === draftId ? 'on' : ''}`}>
          <button className="draft-name" onClick={() => openDraft(d.id, props.panelId)}>
            <Icon name="drafts" size={14} /> <span>{d.name}</span>
          </button>
          <span className="draft-item-actions">
            <button className="icon-btn" disabled={i === 0} onClick={() => void persist(() => window.api.moveDraft(d.id, -1)).then(reload)} aria-label="Subir">
              <Icon name="up" size={12} />
            </button>
            <button className="icon-btn" disabled={i === drafts.length - 1} onClick={() => void persist(() => window.api.moveDraft(d.id, 1)).then(reload)} aria-label="Descer">
              <Icon name="down" size={12} />
            </button>
            <button className="icon-btn" onClick={() => void remove(d.id, d.name)} aria-label={`Excluir ${d.name}`}>
              <Icon name="trash" size={12} />
            </button>
          </span>
        </div>
      ))}
      <button className="btn small" onClick={() => void create()}>
        <Icon name="plus" size={13} /> Novo rascunho
      </button>
    </>
  )

  return (
    <div className={`drafts-view ${props.compact ? 'compact' : ''}`}>
      {!props.compact && (
        <aside className="draft-list" aria-label="Rascunhos">
          <div className="muted small draft-list-head">Rascunhos do projeto</div>
          {list}
        </aside>
      )}
      <section className="draft-main">
        {props.compact && drafts.length > 0 && (
          <div className="draft-compact-pick">
            <select className="form-input auto" value={draftId ?? ''} onChange={(e) => openDraft(e.target.value, props.panelId)} aria-label="Rascunho aberto">
              {drafts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <button className="btn tiny" onClick={() => void create()}>
              <Icon name="plus" size={12} /> Novo
            </button>
          </div>
        )}
        {current ? (
          <DraftEditor key={current.id} draftId={current.id} compact={props.compact} />
        ) : (
          <div className="empty-state">
            <p>Nenhum rascunho ainda.</p>
            <p className="muted small">Crie rascunhos como “Introdução”, “Revisão de literatura” ou “Anotações preliminares”.</p>
            <button className="btn primary" onClick={() => void create()}>
              <Icon name="plus" /> Criar rascunho
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

// ------------------------------------------------------------------ Editor

const SAVE_DELAY = 700

function DraftEditor(props: { draftId: string; compact?: boolean }): ReactNode {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    window.api
      .getDraft(props.draftId)
      .then((d) => alive && setDraft(d))
      .catch((err) => alive && setError(cleanError(err)))
    return () => {
      alive = false
    }
  }, [props.draftId])

  if (error) return <div className="empty-state">{error}</div>
  if (!draft) return <div className="empty-state muted">Abrindo rascunho…</div>
  return <LoadedEditor draft={draft} compact={props.compact} />
}

function LoadedEditor(props: { draft: Draft; compact?: boolean }): ReactNode {
  const { draft } = props
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  const showToast = useStore((s) => s.showToast)
  const [name, setName] = useState(draft.name)
  const [showPicker, setShowPicker] = useState(!props.compact)
  const [showVersions, setShowVersions] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const holding = useRef(false)
  const editorRef = useRef<Editor | null>(null)

  // Mantém o indicador em "Salvando…" enquanto há texto ainda não gravado.
  const hold = (): void => {
    if (holding.current) return
    holding.current = true
    useStore.setState((s) => ({ pending: s.pending + 1 }))
  }
  const release = (): void => {
    if (!holding.current) return
    holding.current = false
    useStore.setState((s) => ({ pending: Math.max(0, s.pending - 1) }))
  }
  const flush = (): void => {
    window.clearTimeout(timer.current)
    const ed = editorRef.current
    if (!holding.current || !ed) return
    const json = ed.getJSON()
    void persist(() => window.api.saveDraft(draft.id, json)).finally(release)
  }

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      TextStyle,
      FontFamily,
      FontSize,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Citation,
      ParagraphSpacing
    ],
    content: draft.content as object,
    shouldRerenderOnTransaction: true,
    editorProps: { attributes: { class: 'draft-doc', spellcheck: 'true', lang: 'pt-BR', 'aria-label': 'Texto do rascunho' } },
    onUpdate: () => {
      hold()
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(flush, SAVE_DELAY)
    }
  })
  editorRef.current = editor

  useEffect(() => {
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      flush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const rename = async (): Promise<void> => {
    if (name.trim() && name !== draft.name && (await persist(() => window.api.renameDraft(draft.id, name)))) await reload()
  }

  const exportDoc = async (kind: 'docx' | 'pdf'): Promise<void> => {
    if (!editor) return
    flush()
    const file = fileSafe(name || 'Rascunho')
    try {
      const r =
        kind === 'docx'
          ? await window.api.exportDraftDocx(file, editor.getJSON())
          : await window.api.exportDraftPdf(file, printableHtml(name, editor.getHTML()))
      if (r.ok) showToast(`Exportado: ${r.path}`)
    } catch (err) {
      showToast(`Não foi possível exportar: ${cleanError(err)}`)
    }
  }

  if (!editor) return null
  return (
    <div className="draft-editor">
      <div className="draft-title-row">
        <input
          className="draft-title"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void rename()}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          aria-label="Nome do rascunho"
        />
        <span className="spacer" />
        <button className={`btn small ${showPicker ? 'active' : ''}`} onClick={() => setShowPicker((v) => !v)}>
          <Icon name="quote" size={14} /> Inserir trecho
        </button>
        <button className="btn small" onClick={() => setShowVersions(true)}>
          <Icon name="restore" size={14} /> Versões
        </button>
        <button className="btn small" onClick={() => void exportDoc('docx')}>
          <Icon name="download" size={14} /> Word
        </button>
        <button className="btn small" onClick={() => void exportDoc('pdf')}>
          <Icon name="download" size={14} /> PDF
        </button>
      </div>
      <Toolbar editor={editor} />
      <div className={`draft-body ${showPicker ? 'with-picker' : ''}`}>
        <div className="draft-scroll">
          <EditorContent editor={editor} className="draft-page" />
          <p className="muted small draft-hint">
            Salvamento automático. Trechos inseridos ficam congelados como foram inseridos; se a origem mudar, aparece ⚠ para você decidir.
          </p>
        </div>
        {showPicker && <ExcerptPicker editor={editor} onClose={() => setShowPicker(false)} />}
      </div>
      {showVersions && (
        <VersionsModal
          draftId={draft.id}
          onClose={() => setShowVersions(false)}
          onRestored={(d) => {
            window.clearTimeout(timer.current)
            release()
            editor.commands.setContent(d.content as object, { emitUpdate: false })
            setShowVersions(false)
            showToast('Versão restaurada. O texto anterior foi guardado como versão.')
          }}
        />
      )}
    </div>
  )
}

const FONTS = [
  { label: 'Times New Roman', value: 'Times New Roman' },
  { label: 'Arial', value: 'Arial' }
]
const SIZES = ['10pt', '11pt', '12pt', '14pt', '16pt', '18pt', '20pt', '24pt']
const TEXT_COLORS = [
  { name: 'Preto', hex: '#000000' },
  { name: 'Cinza', hex: '#6B6963' },
  { name: 'Vermelho', hex: '#C00000' },
  { name: 'Azul', hex: '#1F4E9A' },
  { name: 'Verde', hex: '#2E7D32' },
  { name: 'Laranja', hex: '#C55A11' }
]
const MARKS = [
  { name: 'Amarelo', hex: '#FFF59D' },
  { name: 'Verde', hex: '#C8F7C5' },
  { name: 'Azul', hex: '#CDE8FF' },
  { name: 'Rosa', hex: '#FFD1EC' },
  { name: 'Laranja', hex: '#FFD8A8' }
]

function Toolbar(props: { editor: Editor }): ReactNode {
  const ed = props.editor
  const ts = ed.getAttributes('textStyle') as { fontFamily?: string; fontSize?: string; color?: string }
  const para = ed.getAttributes(ed.isActive('heading') ? 'heading' : 'paragraph') as { lineHeight?: string }
  const block = ed.isActive('heading', { level: 1 }) ? 'h1' : ed.isActive('heading', { level: 2 }) ? 'h2' : ed.isActive('heading', { level: 3 }) ? 'h3' : 'p'
  const inTable = ed.isActive('table')
  const btn = (label: string, active: boolean, run: () => void, content: ReactNode, disabled = false): ReactNode => (
    <button
      type="button"
      className={`tb-btn ${active ? 'on' : ''}`}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
    >
      {content}
    </button>
  )
  const c = (): ReturnType<Editor['chain']> => ed.chain().focus()
  return (
    <div className="draft-toolbar" role="toolbar" aria-label="Formatação">
      {btn('Desfazer', false, () => c().undo().run(), <Icon name="undo" size={14} />, !ed.can().undo())}
      {btn('Refazer', false, () => c().redo().run(), <Icon name="redo" size={14} />, !ed.can().redo())}
      <span className="tb-sep" />
      <select
        className="tb-select"
        value={block}
        onChange={(e) => {
          const v = e.target.value
          if (v === 'p') c().setParagraph().run()
          else c().toggleHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 }).run()
        }}
        aria-label="Estilo do parágrafo"
      >
        <option value="p">Parágrafo</option>
        <option value="h1">Título 1</option>
        <option value="h2">Título 2</option>
        <option value="h3">Título 3</option>
      </select>
      <select
        className="tb-select"
        value={ts.fontFamily ?? 'Times New Roman'}
        onChange={(e) => c().setFontFamily(e.target.value).run()}
        aria-label="Fonte"
      >
        {FONTS.map((f) => (
          <option key={f.value} value={f.value}>
            {f.label}
          </option>
        ))}
      </select>
      <select className="tb-select" value={ts.fontSize ?? '12pt'} onChange={(e) => c().setFontSize(e.target.value).run()} aria-label="Tamanho da fonte">
        {SIZES.map((s) => (
          <option key={s} value={s}>
            {s.replace('pt', '')}
          </option>
        ))}
      </select>
      <select
        className="tb-select"
        value={para.lineHeight ?? '1.5'}
        onChange={(e) => c().setSpacing(e.target.value).run()}
        aria-label="Espaçamento entre linhas"
        title="Espaçamento entre linhas"
      >
        <option value="1">Simples</option>
        <option value="1.5">1,5</option>
        <option value="2">Duplo</option>
      </select>
      <span className="tb-sep" />
      {btn('Negrito', ed.isActive('bold'), () => c().toggleBold().run(), <strong>N</strong>)}
      {btn('Itálico', ed.isActive('italic'), () => c().toggleItalic().run(), <em>I</em>)}
      {btn('Sublinhado', ed.isActive('underline'), () => c().toggleUnderline().run(), <u>S</u>)}
      <span className="tb-sep" />
      {(['left', 'center', 'right', 'justify'] as const).map((a) =>
        btn(
          { left: 'Alinhar à esquerda', center: 'Centralizar', right: 'Alinhar à direita', justify: 'Justificar' }[a],
          ed.isActive({ textAlign: a }),
          () => c().setTextAlign(a).run(),
          <AlignIcon kind={a} />
        )
      )}
      <span className="tb-sep" />
      {btn('Lista com marcadores', ed.isActive('bulletList'), () => c().toggleBulletList().run(), '•≡')}
      {btn('Lista numerada', ed.isActive('orderedList'), () => c().toggleOrderedList().run(), '1.≡')}
      <span className="tb-sep" />
      <span className="tb-colors" aria-label="Cor do texto">
        {TEXT_COLORS.map((t) =>
          btn(`Cor do texto: ${t.name}`, ts.color === t.hex, () => c().setColor(t.hex).run(), <span className="tb-swatch text" style={{ color: t.hex }}>A</span>)
        )}
      </span>
      <span className="tb-colors" aria-label="Realce">
        {MARKS.map((m) =>
          btn(
            `Realce: ${m.name}`,
            ed.isActive('highlight', { color: m.hex }),
            () => c().toggleHighlight({ color: m.hex }).run(),
            <span className="tb-swatch" style={{ background: m.hex }} />
          )
        )}
        {btn('Tirar realce', false, () => c().unsetHighlight().run(), <span className="tb-swatch none">∅</span>)}
      </span>
      <span className="tb-sep" />
      {!inTable
        ? btn('Inserir tabela', false, () => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), <>▦ Tabela</>)
        : (
          <>
            {btn('Linha abaixo', false, () => c().addRowAfter().run(), <>+ linha</>)}
            {btn('Coluna à direita', false, () => c().addColumnAfter().run(), <>+ coluna</>)}
            {btn('Remover linha', false, () => c().deleteRow().run(), <>− linha</>)}
            {btn('Remover coluna', false, () => c().deleteColumn().run(), <>− coluna</>)}
            {btn('Excluir tabela', false, () => c().deleteTable().run(), <>× tabela</>)}
          </>
        )}
    </div>
  )
}

function AlignIcon(props: { kind: 'left' | 'center' | 'right' | 'justify' }): ReactNode {
  const lines = { left: [14, 10, 14, 8], center: [14, 10, 14, 10], right: [14, 10, 14, 8], justify: [14, 14, 14, 14] }[props.kind]
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      {lines.map((w, i) => {
        const x = props.kind === 'right' ? 15 - w : props.kind === 'center' ? (16 - w) / 2 : 1
        return <rect key={i} x={x} y={2 + i * 3.5} width={w} height="1.6" rx="0.5" fill="currentColor" />
      })}
    </svg>
  )
}

// ------------------------------------------------------------------ Inserir trecho

function ExcerptPicker(props: { editor: Editor; onClose: () => void }): ReactNode {
  const data = useStore((s) => s.data)!
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const sourceById = useMemo(() => new Map(data.sources.map((s) => [s.id, s])), [data.sources])
  const order = useMemo(() => new Map(data.sources.map((s, i) => [s.id, i])), [data.sources])
  const list = useMemo(
    () =>
      data.excerpts
        .filter((e) => !cat || e.category_ids.includes(cat))
        .filter((e) => !q.trim() || excerptMatchesText(e, q.trim()))
        .sort((a, b) => (order.get(a.source_id) ?? 0) - (order.get(b.source_id) ?? 0) || a.sort_key - b.sort_key),
    [data.excerpts, cat, q, order]
  )
  const colorOf = (id: string | null): string | undefined => data.colors.find((c) => c.id === id)?.hex

  const insert = (excerptId: string, kind: CitationKind): void => {
    const e = data.excerpts.find((x) => x.id === excerptId)
    if (!e) return
    const attrs: CitationAttrs = citationAttrs(data, e, kind)
    props.editor
      .chain()
      .focus()
      .insertContent([
        { type: 'citation', attrs },
        { type: 'text', text: ' ' }
      ])
      .run()
  }

  return (
    <aside className="excerpt-picker" aria-label="Inserir trecho">
      <div className="picker-head">
        <strong>Inserir trecho</strong>
        <button className="icon-btn" onClick={props.onClose} aria-label="Fechar">
          <Icon name="close" size={13} />
        </button>
      </div>
      <div className="search-box">
        <Icon name="search" size={13} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar trechos e notas" aria-label="Buscar trechos para inserir" />
      </div>
      <select className="form-input" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria">
        <option value="">Todas as categorias</option>
        {data.categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <p className="muted small">Insere onde está o cursor, com a identificação da origem. Você escolhe o que inserir.</p>
      <div className="picker-list">
        {list.length === 0 && <p className="muted small">Nenhum trecho encontrado.</p>}
        {list.map((e) => {
          const s = sourceById.get(e.source_id)
          const primary = e.primary_category_id ?? e.category_ids[0]
          return (
            <div className="picker-item" key={e.id} data-excerpt={e.id}>
              <div className="picker-meta">
                <span className="swatch" style={{ background: colorOf(data.categories.find((c) => c.id === primary)?.color_id ?? null) }} />
                <span>{s ? sourceShortLabel(data, s) : ''}</span>
                {pageLabel(e) && <span className="badge">{pageLabel(e)}</span>}
              </div>
              <div className="picker-text">{excerptText(e)}</div>
              {e.synthesis && <div className="picker-sub">Síntese: {e.synthesis}</div>}
              {e.comment && <div className="picker-sub">Comentário: {e.comment}</div>}
              <div className="picker-actions">
                <button className="btn tiny" onClick={() => insert(e.id, 'literal')} title="Transcrição literal, entre aspas, com página">
                  Citação literal
                </button>
                <button className="btn tiny" disabled={!kindText(e, 'sintese')} onClick={() => insert(e.id, 'sintese')}>
                  Síntese
                </button>
                <button className="btn tiny" disabled={!kindText(e, 'comentario')} onClick={() => insert(e.id, 'comentario')}>
                  Comentário
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </aside>
  )
}

// ------------------------------------------------------------------ Versões

function VersionsModal(props: { draftId: string; onClose: () => void; onRestored: (d: Draft) => void }): ReactNode {
  const [versions, setVersions] = useState<DraftVersion[] | null>(null)
  const confirm = useStore((s) => s.confirm)
  const persist = useStore((s) => s.persist)
  useEffect(() => {
    void window.api.listDraftVersions(props.draftId).then(setVersions)
  }, [props.draftId])
  const fmt = (iso: string): string =>
    new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  return (
    <Modal title="Versões guardadas" onClose={props.onClose} width={620}>
      <p className="muted small">
        Uma versão é guardada automaticamente a cada 10 minutos de edição e antes de qualquer restauração. Restaurar não apaga o texto
        atual: ele vira uma versão.
      </p>
      {versions === null ? (
        <p className="muted">Carregando…</p>
      ) : versions.length === 0 ? (
        <p>Ainda não há versões guardadas deste rascunho.</p>
      ) : (
        <div className="version-list">
          {versions.map((v) => (
            <div className="version-row" key={v.id}>
              <div>
                <strong className="small">{fmt(v.created_at)}</strong>
                {v.reason === 'antes-de-restaurar' && <span className="tag subtle">antes de restaurar</span>}
                <div className="muted small">{v.preview}</div>
              </div>
              <button
                className="btn tiny"
                onClick={async () => {
                  const ok = await confirm({
                    title: 'Restaurar versão',
                    message: `O rascunho volta ao texto de ${fmt(v.created_at)}. O texto atual fica guardado como versão.`,
                    confirmLabel: 'Restaurar'
                  })
                  if (!ok) return
                  let restored: Draft | null = null
                  if (await persist(async () => (restored = await window.api.restoreDraftVersion(v.id)))) props.onRestored(restored!)
                }}
              >
                Restaurar
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}

// ------------------------------------------------------------------ PDF

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function printableHtml(title: string, body: string): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.5; color: #000; margin: 0; }
p { margin: 0 0 6pt; }
h1 { font-size: 16pt; } h2 { font-size: 14pt; } h3 { font-size: 12pt; }
table { border-collapse: collapse; width: 100%; margin: 6pt 0; }
td, th { border: 1px solid #888; padding: 4px 6px; vertical-align: top; }
th { background: #efeeea; }
th p, td p { margin: 0; }
.cit-comentario { color: #6b6963; font-style: italic; }
mark { padding: 0 1px; }
</style></head><body>${body}</body></html>`
}

export { citationDisplay }
