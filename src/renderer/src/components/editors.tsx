import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Author, FieldDef, FieldValue, PartialDate, ProjectData } from '@shared/types'
import { Icon, Modal } from './common'
import { formatAuthors, formatDate, isAuthors, isDate, MONTHS_FULL, optionsFor } from '../util'

function autosize(el: HTMLTextAreaElement | null): void {
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + 2}px`
}

/** Texto editável no lugar: clique para editar, sai do campo para salvar, Esc cancela. */
export function EditableText(props: {
  value: string
  onCommit: (v: string) => void
  multiline?: boolean
  placeholder?: string
  expandTitle?: string
  className?: string
}): ReactNode {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(props.value)
  const [big, setBig] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!editing) setDraft(props.value)
  }, [props.value, editing])

  useLayoutEffect(() => {
    if (editing && ref.current) {
      autosize(ref.current)
      ref.current.focus()
      ref.current.setSelectionRange(ref.current.value.length, ref.current.value.length)
    }
  }, [editing])

  const commit = (): void => {
    setEditing(false)
    if (draft !== props.value) props.onCommit(draft)
  }

  return (
    <div className={`editable ${props.className ?? ''}`}>
      {editing ? (
        <textarea
          ref={ref}
          className="cell-input"
          value={draft}
          rows={1}
          onChange={(e) => {
            setDraft(e.target.value)
            autosize(e.target)
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setDraft(props.value)
              setEditing(false)
            } else if (e.key === 'Enter' && (!props.multiline || e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              commit()
            }
          }}
        />
      ) : (
        <div
          className={props.value ? 'cell-text' : 'cell-text empty'}
          tabIndex={0}
          onClick={() => setEditing(true)}
          onKeyDown={(e) => e.key === 'Enter' && setEditing(true)}
        >
          {props.value || props.placeholder || ''}
        </div>
      )}
      {props.multiline && !editing && (
        <button className="expand-btn" title="Editar em área ampliada" onClick={() => setBig(true)}>
          <Icon name="expand" size={12} />
        </button>
      )}
      {big && (
        <BigTextModal
          title={props.expandTitle ?? 'Editar texto'}
          value={props.value}
          onClose={() => setBig(false)}
          onSave={(v) => {
            setBig(false)
            if (v !== props.value) props.onCommit(v)
          }}
        />
      )}
    </div>
  )
}

export function BigTextModal(props: {
  title: string
  value: string
  onSave: (v: string) => void
  onClose: () => void
}): ReactNode {
  const [v, setV] = useState(props.value)
  return (
    <Modal
      title={props.title}
      onClose={props.onClose}
      width={720}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={() => props.onSave(v)}>
            Salvar
          </button>
        </>
      }
    >
      <textarea className="big-textarea" value={v} onChange={(e) => setV(e.target.value)} autoFocus />
    </Modal>
  )
}

export function SelectInput(props: {
  value: string | null
  options: { id: string; name: string }[]
  onChange: (v: string | null) => void
  emptyLabel?: string
  className?: string
}): ReactNode {
  const known = props.value == null || props.options.some((o) => o.id === props.value)
  return (
    <select
      className={`cell-select ${props.className ?? ''} ${props.value ? '' : 'unset'}`}
      value={props.value ?? ''}
      onChange={(e) => props.onChange(e.target.value || null)}
    >
      <option value="">{props.emptyLabel ?? '—'}</option>
      {!known && <option value={props.value!}>(opção na lixeira)</option>}
      {props.options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  )
}

/** Sim / Não com terceiro estado "sem resposta" (que não é Não). */
export function YesNoInput(props: { value: FieldValue; onChange: (v: string | null) => void }): ReactNode {
  const v = props.value === 'Sim' || props.value === 'Não' ? props.value : ''
  return (
    <select
      className={`cell-select yesno ${v === 'Sim' ? 'yes' : v === 'Não' ? 'no' : 'unset'}`}
      value={v}
      onChange={(e) => props.onChange(e.target.value || null)}
    >
      <option value="">Sem resposta</option>
      <option value="Sim">Sim</option>
      <option value="Não">Não</option>
    </select>
  )
}

export function DateInputs(props: { value: FieldValue; onChange: (v: PartialDate | null) => void }): ReactNode {
  const d = isDate(props.value) ? props.value : {}
  const update = (patch: Partial<PartialDate>): void => {
    const next: PartialDate = { ...d, ...patch }
    for (const k of ['d', 'm', 'y'] as const) if (!next[k]) delete next[k]
    props.onChange(Object.keys(next).length ? next : null)
  }
  return (
    <div className="date-inputs">
      <input
        type="number"
        min={1}
        max={31}
        placeholder="Dia"
        value={d.d ?? ''}
        onChange={(e) => update({ d: e.target.value ? Number(e.target.value) : undefined })}
        aria-label="Dia"
      />
      <select value={d.m ?? ''} onChange={(e) => update({ m: e.target.value ? Number(e.target.value) : undefined })} aria-label="Mês">
        <option value="">Mês</option>
        {MONTHS_FULL.map((m, i) => (
          <option key={m} value={i + 1}>
            {m}
          </option>
        ))}
      </select>
      <input
        type="number"
        min={1000}
        max={2999}
        placeholder="Ano"
        value={d.y ?? ''}
        onChange={(e) => update({ y: e.target.value ? Number(e.target.value) : undefined })}
        aria-label="Ano"
      />
    </div>
  )
}

export function AuthorsInputs(props: { value: FieldValue; onChange: (v: Author[]) => void }): ReactNode {
  const list = isAuthors(props.value) ? props.value : []
  const update = (i: number, patch: Partial<Author>): void =>
    props.onChange(list.map((a, j) => (j === i ? { ...a, ...patch } : a)))
  const move = (i: number, dir: -1 | 1): void => {
    const j = i + dir
    if (j < 0 || j >= list.length) return
    const next = [...list]
    ;[next[i], next[j]] = [next[j], next[i]]
    props.onChange(next)
  }
  return (
    <div className="authors">
      {list.map((a, i) => (
        <div className="author-row" key={`${i}|${a.family}|${a.given}|${a.org ? 1 : 0}`}>
          <span className="author-n">{i + 1}.</span>
          {a.org ? (
            <input
              className="grow"
              placeholder="Nome da instituição (ex.: BRASIL. Ministério da Defesa)"
              defaultValue={a.family}
              onBlur={(e) => e.target.value !== a.family && update(i, { family: e.target.value })}
            />
          ) : (
            <>
              <input
                placeholder="Sobrenome"
                defaultValue={a.family}
                onBlur={(e) => e.target.value !== a.family && update(i, { family: e.target.value })}
              />
              <input
                className="grow"
                placeholder="Nome"
                defaultValue={a.given}
                onBlur={(e) => e.target.value !== a.given && update(i, { given: e.target.value })}
              />
            </>
          )}
          <label className="check" title="Autoria institucional">
            <input type="checkbox" checked={!!a.org} onChange={(e) => update(i, { org: e.target.checked })} /> Instituição
          </label>
          <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir">
            <Icon name="up" size={14} />
          </button>
          <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label="Descer">
            <Icon name="down" size={14} />
          </button>
          <button className="icon-btn" onClick={() => props.onChange(list.filter((_, j) => j !== i))} aria-label="Remover autor">
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
      <button className="btn small" onClick={() => props.onChange([...list, { family: '', given: '' }])}>
        <Icon name="plus" size={14} /> Adicionar autor
      </button>
    </div>
  )
}

/** Editor completo de um campo da fonte (ficha da fonte). */
export function FieldValueEditor(props: {
  field: FieldDef
  value: FieldValue | undefined
  data: ProjectData
  onChange: (v: FieldValue) => void
}): ReactNode {
  const { field, value, data } = props
  switch (field.type) {
    case 'authors':
      return <AuthorsInputs value={value ?? null} onChange={props.onChange} />
    case 'date':
      return <DateInputs value={value ?? null} onChange={props.onChange} />
    case 'select':
      return (
        <SelectInput
          className="form-select"
          value={typeof value === 'string' ? value : null}
          options={optionsFor(data, field.id)}
          onChange={props.onChange}
        />
      )
    case 'yesno':
      return <YesNoInput value={value ?? null} onChange={props.onChange} />
    case 'reference':
      return <div className="muted small">A referência é calculada a partir dos outros campos (chega na etapa 3).</div>
    case 'longtext':
      return <TextInput multiline value={typeof value === 'string' ? value : ''} onCommit={props.onChange} />
    default:
      return <TextInput value={typeof value === 'string' ? value : ''} onCommit={props.onChange} />
  }
}

function TextInput(props: { value: string; onCommit: (v: string) => void; multiline?: boolean }): ReactNode {
  const [v, setV] = useState(props.value)
  useEffect(() => setV(props.value), [props.value])
  const commit = (): void => {
    if (v !== props.value) props.onCommit(v)
  }
  return props.multiline ? (
    <textarea className="form-input" rows={3} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} />
  ) : (
    <input className="form-input" value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} />
  )
}

export function displayValue(field: FieldDef, value: FieldValue | undefined, data: ProjectData): string {
  switch (field.type) {
    case 'authors':
      return formatAuthors(value)
    case 'date':
      return formatDate(value)
    case 'select':
      return typeof value === 'string' ? (data.options.find((o) => o.id === value)?.name ?? '(opção na lixeira)') : ''
    default:
      return typeof value === 'string' ? value : ''
  }
}
