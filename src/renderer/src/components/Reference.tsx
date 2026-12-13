import { useMemo, useState, type ReactNode } from 'react'
import { ABNT_LABEL, REF_TYPES, referenceMarkup, type BiblioData, type Reference } from '@shared/abnt'
import { normalizeDoi, type DoiLookup } from '@shared/crossref'
import type { FieldDef, FieldValue, Source } from '@shared/types'
import { useStore } from '../store'
import { Icon, Modal } from './common'
import { displayValue } from './editors'
import { cleanError, fileOf, pendingNames, referenceFor } from '../util'
import { readPdfHead } from './pdf/pdfjs'

export function RefText(props: { r: Reference }): ReactNode {
  return (
    <>
      {props.r.segments.map((s, i) => (s.b ? <strong key={i}>{s.t}</strong> : <span key={i}>{s.t}</span>))}
    </>
  )
}

/** Caixa com a referência completa, pendências e botão de copiar. */
export function ReferenceBox(props: { source: Source }): ReactNode {
  const data = useStore((s) => s.data)!
  const showToast = useStore((s) => s.showToast)
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  const confirm = useStore((s) => s.confirm)
  const r = referenceFor(data, props.source)
  const pend = pendingNames(data, r)
  const computed = r.computed ?? r
  const [editing, setEditing] = useState<string | null>(null)

  const saveManual = async (text: string | null, base: string | null): Promise<void> => {
    if (await persist(() => window.api.setManualReference(props.source.id, text, base))) await reload()
  }
  const backToComputed = async (): Promise<void> => {
    const ok = await confirm({
      title: 'Voltar à referência calculada',
      message:
        'A referência escrita à mão será descartada e a calculada volta a ser usada na tabela e nas exportações. Se quiser guardar o texto, use “Copiar” antes.',
      confirmLabel: 'Usar a calculada'
    })
    if (ok) await saveManual(null, null)
  }
  const copy = async (): Promise<void> => {
    const html = r.segments.map((s) => (s.b ? `<b>${esc(s.t)}</b>` : esc(s.t))).join('')
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([r.text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' })
        })
      ])
    } catch {
      await navigator.clipboard.writeText(r.text)
    }
    showToast('Referência copiada (com negrito).')
  }
  return (
    <div className="ref-box">
      <div className="ref-box-head">
        <span className="form-label">Referência</span>
        {r.manual ? <span className="tag manual-tag">escrita à mão</span> : <span className="muted small">{ABNT_LABEL}</span>}
        <span className="spacer" />
        {editing === null && (
          <button className="btn tiny" onClick={() => setEditing(r.manual ? props.source.ref_manual ?? '' : referenceMarkup(r))}>
            {r.manual ? 'Editar' : 'Escrever à mão'}
          </button>
        )}
        {r.manual && editing === null && (
          <button className="btn tiny" onClick={() => void backToComputed()}>
            Usar a calculada
          </button>
        )}
        <button className="btn tiny" onClick={() => void copy()}>
          Copiar
        </button>
      </div>
      {editing !== null ? (
        <div className="ref-edit">
          <textarea
            className="form-input"
            rows={4}
            value={editing}
            onChange={(e) => setEditing(e.target.value)}
            aria-label="Referência escrita à mão"
            autoFocus
          />
          <p className="muted small">
            Para casos que o modelo não cobre. Use **duas estrelas** em volta do que vai em negrito. A referência manual é usada na tabela
            e nas exportações, marcada como manual; ela nunca é trocada sem aviso.
          </p>
          <div className="row-actions">
            <button className="btn small" onClick={() => setEditing(null)}>
              Cancelar
            </button>
            <button
              className="btn small primary"
              disabled={!editing.trim()}
              onClick={async () => {
                await saveManual(editing, computed.text)
                setEditing(null)
              }}
            >
              Salvar referência manual
            </button>
          </div>
        </div>
      ) : (
        <p className="ref-text">
          <RefText r={r} />
        </p>
      )}
      {r.manual && r.stale && editing === null && (
        <div className="ref-stale">
          <Icon name="alert" size={13} /> Os dados da fonte mudaram depois que você escreveu esta referência. A calculada agora é:
          <p className="ref-text">
            <RefText r={computed} />
          </p>
          <div className="row-actions">
            <button className="btn tiny" onClick={() => void saveManual(props.source.ref_manual, computed.text)}>
              Manter a minha
            </button>
            <button className="btn tiny" onClick={() => setEditing(props.source.ref_manual ?? '')}>
              Editar a minha
            </button>
            <button className="btn tiny primary" onClick={() => void backToComputed()}>
              Usar a calculada
            </button>
          </div>
        </div>
      )}
      {r.manual ? (
        <div className="ref-ok small">Referência manual: as pendências do modelo não se aplicam.</div>
      ) : pend.length > 0 ? (
        <div className="ref-pending">
          <Icon name="alert" size={13} /> Faltam dados: {pend.join(', ')}. Nada é inventado: preencha na ficha quando souber.
        </div>
      ) : (
        <div className="ref-ok small">Sem pendências para este tipo de fonte.</div>
      )}
    </div>
  )
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// ------------------------------------------------------------------ DOI

/** Busca por DOI e mostra o que mudaria antes de gravar. */
export function DoiImport(props: { source: Source }): ReactNode {
  const data = useStore((s) => s.data)!
  const doiField = data.fields.find((f) => f.role === 'doi')
  const current = doiField ? props.source.values[doiField.id] : null
  const [doi, setDoi] = useState(typeof current === 'string' ? current : '')
  const [busy, setBusy] = useState<'doi' | 'pdf' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<DoiLookup | null>(null)
  const file = fileOf(data, props.source.id)

  const search = async (value = doi): Promise<void> => {
    setError(null)
    setBusy('doi')
    try {
      setResult(await window.api.lookupDoi(value))
    } catch (err) {
      setError(cleanError(err))
    } finally {
      setBusy(null)
    }
  }

  const fromPdf = async (): Promise<void> => {
    if (!file) return
    setError(null)
    setBusy('pdf')
    try {
      const head = await readPdfHead(file.id)
      const found = normalizeDoi(head.text)
      if (!found) {
        setError('Não encontrei um DOI nas primeiras páginas do PDF. Digite o DOI se souber, ou preencha manualmente.')
        return
      }
      setDoi(found)
      await search(found)
    } catch (err) {
      setError(cleanError(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="doi-box">
      <div className="form-row">
        <input
          className="form-input grow"
          placeholder="DOI (ex.: 10.1590/abcd.2020.123)"
          value={doi}
          onChange={(e) => setDoi(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && doi.trim() && void search()}
          aria-label="DOI para buscar"
        />
        <button className="btn small" disabled={!doi.trim() || !!busy} onClick={() => void search()}>
          {busy === 'doi' ? 'Buscando…' : 'Buscar dados pelo DOI'}
        </button>
        {file && (
          <button className="btn small ghost" disabled={!!busy} onClick={() => void fromPdf()} title="Procura um DOI no texto das primeiras páginas">
            {busy === 'pdf' ? 'Lendo PDF…' : 'Achar DOI no PDF'}
          </button>
        )}
      </div>
      {error && <div className="form-error small">{error}</div>}
      {result && <ImportReview source={props.source} result={result} onClose={() => setResult(null)} />}
    </div>
  )
}

interface Row {
  field: FieldDef
  current: FieldValue | undefined
  incoming: FieldValue
  manual: boolean
  same: boolean
}

function ImportReview(props: { source: Source; result: DoiLookup; onClose: () => void }): ReactNode {
  const data = useStore((s) => s.data)!
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  const showToast = useStore((s) => s.showToast)
  const { source, result } = props

  const rows = useMemo((): Row[] => {
    const out: Row[] = []
    for (const [key, value] of Object.entries(result.data) as [keyof BiblioData, FieldValue][]) {
      const field = data.fields.find((f) => f.level === 'source' && f.role === key)
      if (!field || value == null) continue
      out.push(row(field, value))
    }
    const typeField = data.fields.find((f) => f.role === 'source_type')
    const typeOpt = result.type ? data.options.find((o) => o.list_key === typeField?.id && o.tkey === result.type) : null
    if (typeField && typeOpt) out.unshift(row(typeField, typeOpt.id))
    return out

    function row(field: FieldDef, incoming: FieldValue): Row {
      const current = source.values[field.id]
      const empty = current == null || current === '' || (Array.isArray(current) && current.length === 0)
      return {
        field,
        current,
        incoming,
        manual: !empty && !source.origins[field.id],
        same: JSON.stringify(current ?? null) === JSON.stringify(incoming)
      }
    }
  }, [data, source, result])

  // Não sobrescreve o que a usuária digitou sem ela marcar.
  const [checked, setChecked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(rows.map((r) => [r.field.id, !r.same && !r.manual]))
  )
  const changed = rows.filter((r) => !r.same)
  const n = changed.filter((r) => checked[r.field.id]).length

  const apply = async (): Promise<void> => {
    const entries = changed.filter((r) => checked[r.field.id]).map((r) => ({ fieldId: r.field.id, value: r.incoming }))
    if (await persist(() => window.api.applyImported(source.id, entries, 'doi'))) {
      await reload()
      showToast(`${entries.length} campo(s) preenchido(s) a partir do DOI. Ficam marcados como importados.`)
      props.onClose()
    }
  }

  const typeLabel = REF_TYPES.find((t) => t.key === result.type)?.label
  return (
    <Modal
      title="Dados encontrados pelo DOI"
      onClose={props.onClose}
      width={760}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={n === 0} onClick={() => void apply()}>
            Preencher {n} campo(s)
          </button>
        </>
      }
    >
      <p className="muted small">
        Fonte: Crossref{typeLabel ? ` · tipo sugerido: ${typeLabel}` : ''}. Marque o que quer usar. Campos que você já
        preencheu à mão vêm desmarcados; os importados ficam identificados e podem ser corrigidos depois.
      </p>
      {changed.length === 0 ? (
        <p>Os dados da ficha já são iguais aos do Crossref.</p>
      ) : (
        <table className="import-table">
          <thead>
            <tr>
              <th />
              <th>Campo</th>
              <th>Hoje na ficha</th>
              <th>Encontrado</th>
            </tr>
          </thead>
          <tbody>
            {changed.map((r) => (
              <tr key={r.field.id}>
                <td>
                  <input
                    type="checkbox"
                    checked={!!checked[r.field.id]}
                    onChange={(e) => setChecked({ ...checked, [r.field.id]: e.target.checked })}
                    aria-label={`Usar ${r.field.name}`}
                  />
                </td>
                <td>
                  {r.field.name}
                  {r.manual && <div className="tag subtle">você editou</div>}
                </td>
                <td className="muted">{displayValue(r.field, r.current, data) || '—'}</td>
                <td>{displayValue(r.field, r.incoming, data)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  )
}
