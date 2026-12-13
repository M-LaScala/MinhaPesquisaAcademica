import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import 'pdfjs-dist/web/pdf_viewer.css'
import { indexDoc, openPdf, pageText, pdfjs, renderPagePng } from './pdfjs'
import type { Anchor, AnchorRect, Excerpt, Highlight, OcrLine, PdfSearchHit, SourceFile } from '@shared/types'
import { useStore } from '../../store'
import { Icon } from '../common'
import { ExcerptModal, NewExcerptModal } from '../ExcerptModals'
import { anchorPages, cleanText, highlightColors, hitTest, mergeRects } from './geometry'
import { cleanError, contrastText, sourceTitle } from '../../util'

const PAGE_GAP = 16

interface PendingSel {
  anchor: Anchor
  x: number
  y: number
}

interface Props {
  file: SourceFile
  files: SourceFile[]
  onSelectFile: (id: string) => void
  showTable: boolean
  canShowTable?: boolean
  onToggleTable: () => void
}

export function PdfViewer(props: Props): ReactNode {
  const { file } = props
  const data = useStore((s) => s.data)!
  const target = useStore((s) => s.readerTarget)
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  const showToast = useStore((s) => s.showToast)
  const updateView = useStore((s) => s.updateView)
  const opacity = data.project.view.highlightOpacity ?? 0.8

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [baseSize, setBaseSize] = useState<{ w: number; h: number } | null>(null)
  const [sizes, setSizes] = useState<Record<number, { w: number; h: number }>>({})
  const [zoom, setZoom] = useState<'fit' | number>('fit')
  const [containerW, setContainerW] = useState(800)
  const [visible, setVisible] = useState<Set<number>>(() => new Set([1, 2, 3]))
  const [current, setCurrent] = useState(1)
  const [noText, setNoText] = useState<Set<number>>(() => new Set())
  const [pending, setPending] = useState<PendingSel | null>(null)
  const [popover, setPopover] = useState<{ h: Highlight; x: number; y: number } | null>(null)
  const [areaMode, setAreaMode] = useState(false)
  const [draft, setDraft] = useState<AnchorRect | null>(null)
  const [flash, setFlash] = useState<{ anchor: Anchor; key: number } | null>(null)
  const [openExcerpt, setOpenExcerpt] = useState<string | null>(null)
  const [areaExcerpt, setAreaExcerpt] = useState<{ anchor: Anchor; categoryId: string; others: string[] } | null>(null)
  const [pageInput, setPageInput] = useState('1')
  const [ocr, setOcr] = useState<Map<number, OcrLine[]>>(() => new Map())
  const [ocrRun, setOcrRun] = useState<{ done: number; total: number } | null>(null)
  const ocrCancel = useRef(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [findTerm, setFindTerm] = useState('')
  const [findHits, setFindHits] = useState<PdfSearchHit[] | null>(null)
  const [findIdx, setFindIdx] = useState(0)
  const findInput = useRef<HTMLInputElement>(null)

  const scrollRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)
  const posRef = useRef({ page: 1, frac: 0 })
  const initialScrollFor = useRef<string | null>(null)
  const saveTimer = useRef<number | undefined>(undefined)

  const numPages = doc?.numPages ?? 0
  const scale = useMemo(() => {
    if (!baseSize) return 1
    const s = zoom === 'fit' ? (containerW - 48) / baseSize.w : zoom
    return Math.min(4, Math.max(0.35, s))
  }, [zoom, containerW, baseSize])

  // ---- Carregar o documento
  useEffect(() => {
    let cancelled = false
    let task: ReturnType<typeof openPdf> | null = null
    setDoc(null)
    setBaseSize(null)
    setSizes({})
    setNoText(new Set())
    setError(null)
    setPending(null)
    setPopover(null)
    setOcr(new Map())
    setFindHits(null)
    ;(async () => {
      const bytes = await window.api.readPdf(file.id)
      task = openPdf(bytes)
      const loaded = await task.promise
      if (cancelled) return
      const first = await loaded.getPage(1)
      const vp = first.getViewport({ scale: 1 })
      setBaseSize({ w: vp.width, h: vp.height })
      setDoc(loaded)
      // Detecta PDF sem texto selecionável (digitalizado) nas primeiras páginas.
      let anyText = false
      for (let i = 1; i <= Math.min(3, loaded.numPages); i++) {
        const tc = await (await loaded.getPage(i)).getTextContent()
        if (tc.items.some((it) => 'str' in it && it.str.trim())) {
          anyText = true
          break
        }
      }
      if (file.page_count !== loaded.numPages || file.has_text !== anyText) {
        await window.api.setFileInfo(file.id, loaded.numPages, anyText)
      }
      const ocrPages = await window.api.getOcrPages(file.id)
      if (cancelled) return
      setOcr(new Map(ocrPages.map((p) => [p.page, p.lines])))
      // Prepara a busca no texto integral (uma vez por arquivo).
      if (file.indexed_pages < loaded.numPages && (await indexDoc(file.id, loaded, () => cancelled)) !== null) {
        markFile(file.id, { indexed_pages: loaded.numPages, page_count: loaded.numPages })
      }
    })().catch((err) => !cancelled && setError(cleanError(err)))
    return () => {
      cancelled = true
      void task?.destroy()
    }
  }, [file.id])

  // ---- Largura disponível (para "ajustar à largura")
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    // Largura 0 = painel escondido: mantém o zoom anterior.
    const ro = new ResizeObserver(() => el.clientWidth > 0 && setContainerW(el.clientWidth))
    ro.observe(el)
    if (el.clientWidth > 0) setContainerW(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  // ---- Renderiza só as páginas próximas da área visível
  useEffect(() => {
    const root = scrollRef.current
    const pagesEl = pagesRef.current
    if (!root || !pagesEl || !doc) return
    const io = new IntersectionObserver(
      (entries) => {
        setVisible((prev) => {
          const next = new Set(prev)
          for (const e of entries) {
            const n = Number((e.target as HTMLElement).dataset.page)
            if (e.isIntersecting) next.add(n)
            else next.delete(n)
          }
          return next
        })
      },
      { root, rootMargin: '1200px 0px' }
    )
    pagesEl.querySelectorAll('.pdf-page').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [doc, numPages])

  const pageEl = useCallback((n: number): HTMLElement | null => {
    return pagesRef.current?.querySelector(`.pdf-page[data-page="${n}"]`) ?? null
  }, [])

  const scrollToPage = useCallback(
    (n: number, frac = 0, offset = 0) => {
      const el = pageEl(n)
      const sc = scrollRef.current
      if (!el || !sc) return
      sc.scrollTop = el.offsetTop + el.offsetHeight * frac - offset
    },
    [pageEl]
  )

  // ---- Mantém a posição ao mudar o zoom
  useLayoutEffect(() => {
    if (!doc) return
    scrollToPage(posRef.current.page, posRef.current.frac)
  }, [scale])

  // ---- Posição inicial: retomar onde parou (ou ir para o trecho pedido)
  useEffect(() => {
    if (!doc || !baseSize || initialScrollFor.current === file.id) return
    initialScrollFor.current = file.id
    if ((!target || target.fileId !== file.id) && file.last_page && file.last_page > 1) {
      requestAnimationFrame(() => scrollToPage(Math.min(file.last_page!, doc.numPages)))
    }
  }, [doc, baseSize, file.id, file.last_page, target, scrollToPage])

  // Painel que volta a aparecer (layout trocado ou outro painel des-maximizado): retoma a posição.
  const wasHidden = useRef(false)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === 0) wasHidden.current = true
      else if (wasHidden.current) {
        wasHidden.current = false
        requestAnimationFrame(() => scrollToPage(posRef.current.page, posRef.current.frac))
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [scrollToPage])

  // ---- Ir até um trecho (vindo da tabela) ou até uma página encontrada na busca
  useEffect(() => {
    if (!target || !doc || !baseSize || target.fileId !== file.id) return
    useStore.setState({ readerTarget: null })
    if (target.page) {
      const pg = Math.min(target.page, doc.numPages)
      requestAnimationFrame(() => scrollToPage(pg, 0, 0))
      if (target.term) {
        setFindTerm(target.term)
        setFindQuery(target.term)
        setFindOpen(true)
      }
      return
    }
    const ex = data.excerpts.find((e) => e.id === target.excerptId)
    if (!ex) return
    const anchor = ex.anchor
    requestAnimationFrame(() => {
      if (anchor && anchor.rects.length) {
        const r = [...anchor.rects].sort((a, b) => a.p - b.p || a.y - b.y)[0]
        scrollToPage(r.p, r.y, 140)
        setFlash({ anchor, key: target.nonce })
        setTimeout(() => setFlash((f) => (f?.key === target.nonce ? null : f)), 2600)
      } else if (ex.page_start) {
        scrollToPage(ex.page_start)
        showToast('Este trecho foi registrado manualmente: abrindo na página informada.')
      }
    })
  }, [target, doc, baseSize, data.excerpts, scrollToPage, showToast])

  // ---- Busca dentro deste PDF
  useEffect(() => {
    const t = window.setTimeout(() => setFindTerm(findQuery.trim()), 300)
    return () => window.clearTimeout(t)
  }, [findQuery])

  useEffect(() => {
    if (!findTerm) {
      setFindHits(null)
      return
    }
    let alive = true
    void window.api.searchPdfText(data.project.id, findTerm, file.id).then((hits) => {
      if (!alive) return
      setFindHits(hits)
      const here = Math.max(0, hits.findIndex((h) => h.page >= posRef.current.page))
      setFindIdx(here)
      // Como a busca do navegador: vai até o primeiro resultado a partir da página atual.
      if (hits[here] && hits[here].page !== posRef.current.page) scrollToPage(hits[here].page, 0, 0)
    })
    return () => {
      alive = false
    }
  }, [findTerm, file.id, data.project.id, ocr])

  const goHit = (dir: 1 | -1): void => {
    if (!findHits?.length) return
    const i = (findIdx + dir + findHits.length) % findHits.length
    setFindIdx(i)
    scrollToPage(findHits[i].page, 0, 0)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'f') return
      const panel = scrollRef.current?.closest('.ws-panel')
      if (!panel || panel.classList.contains('hidden')) return
      const focused = document.querySelector('.ws-panel.focused')
      if (focused && focused !== panel) return
      e.preventDefault()
      setFindOpen(true)
      requestAnimationFrame(() => findInput.current?.select())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---- OCR (páginas digitalizadas)
  const markFile = (id: string, patch: Partial<SourceFile>): void =>
    useStore.setState((s) => (s.data ? { data: { ...s.data, files: s.data.files.map((f) => (f.id === id ? { ...f, ...patch } : f)) } } : {}))

  const runOcr = async (pages: number[] | 'all'): Promise<void> => {
    if (!doc || ocrRun) return
    ocrCancel.current = false
    let list = pages
    if (list === 'all') {
      setOcrRun({ done: 0, total: doc.numPages })
      list = []
      for (let n = 1; n <= doc.numPages; n++) if (!ocr.has(n) && !(await pageText(doc, n))) list.push(n)
    }
    if (!list.length) {
      setOcrRun(null)
      showToast('Todas as páginas já têm texto.')
      return
    }
    setOcrRun({ done: 0, total: list.length })
    let done = 0
    try {
      for (const n of list) {
        if (ocrCancel.current) break
        const png = await renderPagePng(doc, n)
        const res = await window.api.ocrPage(file.id, n, png)
        setOcr((prev) => new Map(prev).set(n, res.lines))
        done++
        setOcrRun({ done, total: list.length })
      }
      showToast(
        ocrCancel.current
          ? `OCR interrompido: ${done} página(s) reconhecida(s).`
          : `Texto reconhecido em ${done} página(s). Confira: o OCR pode errar letras.`
      )
    } catch (err) {
      showToast(`Não foi possível reconhecer o texto: ${cleanError(err)}`)
    } finally {
      setOcrRun(null)
      markFile(file.id, { ocr_pages: (file.ocr_pages ?? 0) + done })
    }
  }

  // ---- Página atual e salvamento de "onde parei"
  const onScroll = (): void => {
    const sc = scrollRef.current
    if (!sc || !doc) return
    const probe = sc.scrollTop + sc.clientHeight * 0.3
    let page = 1
    for (let n = 1; n <= doc.numPages; n++) {
      const el = pageEl(n)
      if (!el) break
      if (el.offsetTop <= probe) page = n
      else break
    }
    const el = pageEl(page)
    if (el) posRef.current = { page, frac: Math.max(0, (sc.scrollTop - el.offsetTop) / el.offsetHeight) }
    if (page !== current) {
      setCurrent(page)
      setPageInput(String(page))
      window.clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => void window.api.setLastPage(file.id, page), 700)
    }
  }

  // ---- Destaques por página
  const fileHighlights = useMemo(() => data.highlights.filter((h) => h.source_file_id === file.id), [data.highlights, file.id])
  const excerptById = useMemo(() => new Map(data.excerpts.map((e) => [e.id, e])), [data.excerpts])
  const byPage = useMemo(() => {
    const m = new Map<number, Highlight[]>()
    for (const h of fileHighlights) {
      for (const p of new Set(h.anchor.rects.map((r) => r.p))) {
        if (!m.has(p)) m.set(p, [])
        m.get(p)!.push(h)
      }
    }
    return m
  }, [fileHighlights])

  // ---- Seleção de texto / clique em destaque
  const pointOnPage = (clientX: number, clientY: number): { n: number; px: number; py: number } | null => {
    const els = pagesRef.current?.querySelectorAll<HTMLElement>('.pdf-page') ?? []
    for (const el of els) {
      const b = el.getBoundingClientRect()
      if (clientX >= b.left && clientX <= b.right && clientY >= b.top && clientY <= b.bottom) {
        return { n: Number(el.dataset.page), px: (clientX - b.left) / b.width, py: (clientY - b.top) / b.height }
      }
    }
    return null
  }

  const relPos = (clientX: number, clientY: number): { x: number; y: number } => {
    const b = pagesRef.current!.getBoundingClientRect()
    return { x: clientX - b.left, y: clientY - b.top }
  }

  const onMouseUp = (e: React.MouseEvent): void => {
    if ((e.target as Element).closest('.sel-toolbar, .hl-popover')) return
    if (areaMode) return
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      const pt = pointOnPage(e.clientX, e.clientY)
      const h = pt ? hitTest(byPage.get(pt.n) ?? [], pt.n, pt.px, pt.py) : undefined
      setPending(null)
      if (h) {
        const pos = relPos(e.clientX, e.clientY)
        setPopover({ h, x: pos.x, y: pos.y + 10 })
      } else setPopover(null)
      return
    }
    const range = sel.getRangeAt(0)
    if (!pagesRef.current?.contains(range.commonAncestorContainer)) return
    const pages = [...(pagesRef.current.querySelectorAll<HTMLElement>('.pdf-page') ?? [])].map((el) => ({
      n: Number(el.dataset.page),
      b: el.getBoundingClientRect()
    }))
    const rects: AnchorRect[] = []
    for (const cr of range.getClientRects()) {
      const cx = cr.left + cr.width / 2
      const cy = cr.top + cr.height / 2
      const pg = pages.find((p) => cx >= p.b.left && cx <= p.b.right && cy >= p.b.top && cy <= p.b.bottom)
      if (!pg) continue
      rects.push({
        p: pg.n,
        x: (cr.left - pg.b.left) / pg.b.width,
        y: (cr.top - pg.b.top) / pg.b.height,
        w: cr.width / pg.b.width,
        h: cr.height / pg.b.height
      })
    }
    const merged = mergeRects(rects)
    const text = cleanText(sel.toString())
    if (!text || merged.length === 0) return
    const last = range.getClientRects()[range.getClientRects().length - 1]
    const pos = relPos(last ? last.right : e.clientX, last ? last.bottom : e.clientY)
    const anc = range.commonAncestorContainer
    const fromOcr = !!(anc instanceof Element ? anc : anc.parentElement)?.closest('.ocr-layer')
    setPopover(null)
    setPending({ anchor: { rects: merged, exact: text, ...(fromOcr ? { ocr: true } : {}) }, x: pos.x, y: pos.y + 8 })
  }

  // ---- Marcar área (PDF digitalizado / figuras)
  const onMouseDown = (e: React.MouseEvent): void => {
    if (!areaMode || e.button !== 0) return
    if ((e.target as Element).closest('.sel-toolbar, .hl-popover')) return
    const start = pointOnPage(e.clientX, e.clientY)
    if (!start) return
    e.preventDefault()
    setPending(null)
    setPopover(null)
    const el = pageEl(start.n)!
    const onMove = (ev: MouseEvent): void => {
      const b = el.getBoundingClientRect()
      const px = Math.min(1, Math.max(0, (ev.clientX - b.left) / b.width))
      const py = Math.min(1, Math.max(0, (ev.clientY - b.top) / b.height))
      setDraft({
        p: start.n,
        x: Math.min(start.px, px),
        y: Math.min(start.py, py),
        w: Math.abs(px - start.px),
        h: Math.abs(py - start.py)
      })
    }
    const onUp = (ev: MouseEvent): void => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setDraft((d) => {
        if (d && d.w > 0.01 && d.h > 0.005) {
          const pos = relPos(ev.clientX, ev.clientY)
          setPending({ anchor: { rects: [d], exact: '', area: true }, x: pos.x, y: pos.y + 8 })
        }
        return null
      })
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const clearSelection = (): void => {
    window.getSelection()?.removeAllRanges()
    setPending(null)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setPending(null)
        setPopover(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const sendToCategory = async (categoryIds: string[]): Promise<void> => {
    if (!pending || !categoryIds.length) return
    const anchor = pending.anchor
    if (anchor.area) {
      setAreaExcerpt({ anchor, categoryId: categoryIds[0], others: categoryIds.slice(1) })
      clearSelection()
      return
    }
    const { start, end } = anchorPages(anchor)
    clearSelection()
    const created = await useStore.getState().createExcerpt({
      source_id: file.source_id,
      category_ids: categoryIds,
      page_start: start,
      page_end: end,
      printed_page: null,
      text: anchor.exact,
      is_manual: false,
      source_file_id: file.id,
      anchor
    })
    if (created) useStore.setState({ focusExcerptId: created.id })
  }

  const plainHighlight = async (colorId: string): Promise<void> => {
    if (!pending) return
    const anchor = pending.anchor
    clearSelection()
    if (await persist(() => window.api.createHighlight(file.id, colorId, anchor))) await reload()
  }

  const zoomBy = (f: number): void => setZoom(Math.round(Math.min(4, Math.max(0.35, scale * f)) * 100) / 100)

  const source = data.sources.find((s) => s.id === file.source_id)

  return (
    <div className="pdf-viewer">
      <div className="reader-toolbar">
        <select
          className="doc-select"
          value={file.id}
          onChange={(e) => props.onSelectFile(e.target.value)}
          title="Documento aberto"
        >
          {props.files.map((f) => {
            const s = data.sources.find((x) => x.id === f.source_id)
            return (
              <option key={f.id} value={f.id}>
                {s ? sourceTitle(data, s) : f.original_name}
              </option>
            )
          })}
        </select>
        <div className="tb-group">
          <button className="icon-btn" onClick={() => scrollToPage(Math.max(1, current - 1))} aria-label="Página anterior">
            <Icon name="up" size={15} />
          </button>
          <input
            className="page-input"
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const n = Math.min(numPages, Math.max(1, Number(pageInput) || 1))
                scrollToPage(n)
              }
            }}
            aria-label="Página"
          />
          <span className="muted small">/ {numPages || '…'}</span>
          <button
            className="icon-btn"
            onClick={() => scrollToPage(Math.min(numPages, current + 1))}
            aria-label="Próxima página"
          >
            <Icon name="down" size={15} />
          </button>
        </div>
        <div className="tb-group">
          <button className="icon-btn" onClick={() => zoomBy(1 / 1.15)} aria-label="Diminuir zoom">
            −
          </button>
          <button className={`btn tiny ${zoom === 'fit' ? 'active' : ''}`} onClick={() => setZoom('fit')} title="Ajustar à largura">
            {Math.round(scale * 100)}%
          </button>
          <button className="icon-btn" onClick={() => zoomBy(1.15)} aria-label="Aumentar zoom">
            +
          </button>
        </div>
        <label className="tb-group opacity-ctl" title="Opacidade dos destaques (65% a 100%)">
          <span className="muted small">Cor</span>
          <input
            type="range"
            min={65}
            max={100}
            value={Math.round(opacity * 100)}
            onChange={(e) => updateView({ highlightOpacity: Number(e.target.value) / 100 })}
          />
          <span className="small mono">{Math.round(opacity * 100)}%</span>
        </label>
        <button
          className={`btn small ${areaMode ? 'active' : ''}`}
          onClick={() => {
            setAreaMode((v) => !v)
            clearSelection()
          }}
          title="Desenhar um retângulo para marcar uma área (útil em PDF digitalizado)"
        >
          ▭ Marcar área
        </button>
        <button
          className={`btn small ${findOpen ? 'active' : ''}`}
          onClick={() => {
            setFindOpen((v) => !v)
            requestAnimationFrame(() => findInput.current?.focus())
          }}
          title="Buscar palavras neste PDF (Ctrl/⌘+F)"
        >
          <Icon name="search" size={14} /> Buscar
        </button>
        <span className="spacer" />
        {props.canShowTable !== false && (
          <button className={`btn small ${props.showTable ? 'active' : ''}`} onClick={props.onToggleTable}>
            <Icon name="review" size={14} /> Tabela ao lado
          </button>
        )}
      </div>

      {findOpen && (
        <div className="find-bar" role="search">
          <Icon name="search" size={14} />
          <input
            ref={findInput}
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') goHit(e.shiftKey ? -1 : 1)
              if (e.key === 'Escape') setFindOpen(false)
            }}
            placeholder="Buscar neste PDF"
            aria-label="Buscar neste PDF"
          />
          <span className="muted small find-count">
            {!findTerm ? '' : findHits === null ? 'buscando…' : findHits.length === 0 ? 'nada encontrado' : `página ${findHits[findIdx]?.page} · ${findIdx + 1} de ${findHits.length}`}
          </span>
          <button className="icon-btn" onClick={() => goHit(-1)} disabled={!findHits?.length} aria-label="Resultado anterior">
            <Icon name="up" size={14} />
          </button>
          <button className="icon-btn" onClick={() => goHit(1)} disabled={!findHits?.length} aria-label="Próximo resultado">
            <Icon name="down" size={14} />
          </button>
          <button
            className="icon-btn"
            onClick={() => {
              setFindOpen(false)
              setFindQuery('')
            }}
            aria-label="Fechar busca"
          >
            <Icon name="close" size={13} />
          </button>
        </div>
      )}

      {ocrRun ? (
        <div className="reader-banner info">
          <span className="spinner" /> Reconhecendo texto (OCR)… {ocrRun.done} de {ocrRun.total} página(s). Fica tudo no computador.
          <button className="btn tiny" onClick={() => (ocrCancel.current = true)}>
            Parar
          </button>
        </div>
      ) : ocr.size > 0 ? (
        <div className="reader-banner info">
          <Icon name="alert" size={14} />
          <span>
            Texto reconhecido por OCR em {ocr.size} página(s): dá para selecionar e destacar, mas o OCR pode errar letras. Confira a
            transcrição do trecho (ela pode ser corrigida, mantendo o texto original).
          </span>
          {file.has_text === false && ocr.size < numPages && (
            <button className="btn tiny" onClick={() => void runOcr('all')}>
              Reconhecer as outras páginas
            </button>
          )}
        </div>
      ) : (
        file.has_text === false && (
          <div className="reader-banner">
            <Icon name="alert" size={14} /> Este PDF parece digitalizado (sem texto selecionável).
            <button className="btn tiny primary" onClick={() => void runOcr('all')} disabled={!doc}>
              Reconhecer texto (OCR)
            </button>
            <span>ou use <strong>Marcar área</strong> e digite o trecho (fica identificado como inserção manual).</span>
          </div>
        )
      )}

      <div
        className={`pdf-scroll ${areaMode ? 'area-mode' : ''}`}
        ref={scrollRef}
        onScroll={onScroll}
        onMouseUp={onMouseUp}
        onMouseDown={onMouseDown}
      >
        {error && (
          <div className="placeholder">
            <h1>Não foi possível abrir o PDF</h1>
            <p>{error}</p>
          </div>
        )}
        {!doc && !error && <div className="pdf-loading">Abrindo {source ? sourceTitle(data, source) : 'documento'}…</div>}
        <div className="pdf-pages" ref={pagesRef}>
          {doc &&
            baseSize &&
            Array.from({ length: numPages }, (_, i) => i + 1).map((n) => (
              <PageView
                key={n}
                doc={doc}
                n={n}
                scale={scale}
                size={sizes[n] ?? baseSize}
                active={visible.has(n)}
                highlights={byPage.get(n)}
                excerptById={excerptById}
                opacity={opacity}
                flash={flash?.anchor}
                draft={draft?.p === n ? draft : null}
                noText={noText.has(n) && !ocr.has(n)}
                ocr={ocr.get(n)}
                findTerm={findOpen ? findTerm : ''}
                ocrBusy={!!ocrRun}
                onOcr={() => void runOcr([n])}
                onSize={(s) =>
                  setSizes((prev) => (prev[n]?.w === s.w && prev[n]?.h === s.h ? prev : { ...prev, [n]: s }))
                }
                onNoText={() => setNoText((prev) => (prev.has(n) ? prev : new Set(prev).add(n)))}
              />
            ))}
          {pending && (
            <SelectionToolbar
              pending={pending}
              onCategory={(ids) => void sendToCategory(ids)}
              onPlain={(id) => void plainHighlight(id)}
              onClose={clearSelection}
            />
          )}
          {popover && (
            <HighlightPopover
              h={popover.h}
              x={popover.x}
              y={popover.y}
              excerpt={popover.h.excerpt_id ? excerptById.get(popover.h.excerpt_id) : undefined}
              showTable={props.showTable}
              onClose={() => setPopover(null)}
              onOpenExcerpt={(id) => {
                setPopover(null)
                setOpenExcerpt(id)
              }}
            />
          )}
        </div>
      </div>
      {openExcerpt && <ExcerptModal excerptId={openExcerpt} onClose={() => setOpenExcerpt(null)} />}
      {areaExcerpt && (
        <NewExcerptModal
          sourceId={file.source_id}
          fileId={file.id}
          anchor={areaExcerpt.anchor}
          initialCategoryId={areaExcerpt.categoryId}
          initialOthers={areaExcerpt.others}
          onClose={() => setAreaExcerpt(null)}
        />
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Página

interface PageProps {
  doc: PDFDocumentProxy
  n: number
  scale: number
  size: { w: number; h: number }
  active: boolean
  highlights: Highlight[] | undefined
  excerptById: Map<string, Excerpt>
  opacity: number
  flash: Anchor | undefined
  draft: AnchorRect | null
  noText: boolean
  ocr: OcrLine[] | undefined
  findTerm: string
  ocrBusy: boolean
  onOcr: () => void
  onSize: (s: { w: number; h: number }) => void
  onNoText: () => void
}

const PageView = memo(function PageView(props: PageProps): ReactNode {
  const { doc, n, scale, active } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const [rendered, setRendered] = useState(false)
  const [textReady, setTextReady] = useState(0)
  const data = useStore((s) => s.data)!

  useEffect(() => {
    if (!active) {
      setRendered(false)
      return
    }
    let cancelled = false
    let task: RenderTask | null = null
    let textLayer: pdfjs.TextLayer | null = null
    ;(async () => {
      const page = await doc.getPage(n)
      if (cancelled) return
      const base = page.getViewport({ scale: 1 })
      props.onSize({ w: base.width, h: base.height })
      const viewport = page.getViewport({ scale })
      const canvas = canvasRef.current!
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.floor(viewport.width * dpr)
      canvas.height = Math.floor(viewport.height * dpr)
      canvas.style.width = `${Math.floor(viewport.width)}px`
      canvas.style.height = `${Math.floor(viewport.height)}px`
      task = page.render({ canvas, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined })
      await task.promise
      if (cancelled) return
      setRendered(true)
      const tc = await page.getTextContent()
      if (cancelled || !textRef.current) return
      if (!tc.items.some((it) => 'str' in it && it.str.trim())) props.onNoText()
      textRef.current.replaceChildren()
      textLayer = new pdfjs.TextLayer({ textContentSource: tc, container: textRef.current, viewport })
      await textLayer.render()
      if (!cancelled) setTextReady((v) => v + 1)
    })().catch((err) => {
      if (!(err instanceof pdfjs.RenderingCancelledException)) console.warn('Falha ao desenhar página', n, err)
    })
    return () => {
      cancelled = true
      task?.cancel()
      textLayer?.cancel()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, n, scale, active])

  const w = Math.floor(props.size.w * scale)
  const h = Math.floor(props.size.h * scale)
  const pageRef = useRef<HTMLDivElement>(null)

  // Realça as palavras buscadas na camada de texto (do PDF ou do OCR).
  useEffect(() => {
    const el = pageRef.current
    if (!el) return
    el.querySelectorAll('.find-hit').forEach((s) => s.classList.remove('find-hit'))
    const words = normalizeFind(props.findTerm).split(/\s+/).filter((t) => t.length >= 2)
    if (!words.length || !active) return
    el.querySelectorAll<HTMLElement>('.textLayer span, .ocr-line').forEach((s) => {
      const t = normalizeFind(s.textContent ?? '')
      if (words.some((wd) => t.includes(wd))) s.classList.add('find-hit')
    })
  }, [props.findTerm, textReady, props.ocr, active, w])
  const pct = (v: number): string => `${v * 100}%`
  const box = (r: AnchorRect): React.CSSProperties => ({ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) })

  return (
    <div
      ref={pageRef}
      className="pdf-page"
      data-page={n}
      style={
        {
          width: w,
          height: h,
          marginBottom: PAGE_GAP,
          '--scale-factor': scale,
          '--total-scale-factor': scale,
          '--scale-round-x': '1px',
          '--scale-round-y': '1px'
        } as React.CSSProperties
      }
    >
      <canvas ref={canvasRef} className={rendered ? '' : 'pending'} />
      <div className="hl-layer">
        {props.highlights?.map((hl) => {
          const ex = hl.excerpt_id ? props.excerptById.get(hl.excerpt_id) : undefined
          const colors = highlightColors(data, hl, ex)
          const main = colors[0]
          const dark = contrastText(main) === '#ffffff'
          const rects = hl.anchor.rects.filter((r) => r.p === n)
          return (
            <Fragment key={hl.id}>
              {rects.map((r, i) =>
                hl.anchor.area ? (
                  <div key={i} className="hl-area" style={{ ...box(r), borderColor: main, background: `${main}33` }} />
                ) : dark ? (
                  <Fragment key={i}>
                    <div className="hl-inv" style={box(r)} />
                    <div className="hl-col" style={{ ...box(r), background: main, opacity: props.opacity }} />
                  </Fragment>
                ) : (
                  <div key={i} className="hl-light" style={{ ...box(r), background: main, opacity: props.opacity }} />
                )
              )}
              {hl.excerpt_id && rects[0] && (
                <div
                  className="hl-tab"
                  style={{ left: pct(Math.max(0, rects[0].x - 0.008)), top: pct(rects[0].y), height: pct(rects[0].h), background: main }}
                  title="Vinculado à tabela"
                />
              )}
              {colors.length > 1 &&
                rects.map((r, i) => (
                  <div
                    key={`x${i}`}
                    className="hl-extra"
                    style={{
                      left: pct(r.x),
                      top: pct(r.y + r.h),
                      width: pct(r.w),
                      background: `linear-gradient(to right, ${colors
                        .slice(1)
                        .map((c, j, arr) => `${c} ${(j / arr.length) * 100}% ${((j + 1) / arr.length) * 100}%`)
                        .join(', ')})`
                    }}
                  />
                ))}
            </Fragment>
          )
        })}
        {props.flash?.rects
          .filter((r) => r.p === n)
          .map((r, i) => <div key={`f${i}`} className="hl-flash" style={box(r)} />)}
        {props.draft && <div className="hl-draft" style={box(props.draft)} />}
      </div>
      <div className="textLayer" ref={textRef} />
      {props.ocr && <OcrLayer lines={props.ocr} w={w} h={h} />}
      {props.noText && (
        <div className="page-notext">
          Página sem texto selecionável.
          <button className="link-btn" onClick={props.onOcr} disabled={props.ocrBusy}>
            Reconhecer texto (OCR)
          </button>
          ou use “Marcar área”.
        </div>
      )}
      {props.ocr && <div className="page-ocr-tag" title="O texto desta página foi reconhecido por OCR">OCR</div>}
      <div className="page-num">{n}</div>
    </div>
  )
})

function normalizeFind(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

let measureCtx: CanvasRenderingContext2D | null = null

/** Camada de texto invisível criada a partir do OCR: permite selecionar, destacar e buscar em página digitalizada. */
const OcrLayer = memo(function OcrLayer(props: { lines: OcrLine[]; w: number; h: number }): ReactNode {
  measureCtx ??= document.createElement('canvas').getContext('2d')
  return (
    <div className="ocr-layer">
      {props.lines.map((l, i) => {
        const x0 = Math.min(...l.words.map((wd) => wd.x))
        const y0 = Math.min(...l.words.map((wd) => wd.y))
        const x1 = Math.max(...l.words.map((wd) => wd.x + wd.w))
        const y1 = Math.max(...l.words.map((wd) => wd.y + wd.h))
        const text = l.words.map((wd) => wd.t).join(' ')
        const fontPx = Math.max(4, (y1 - y0) * props.h * 0.92)
        measureCtx!.font = `${fontPx}px sans-serif`
        const natural = measureCtx!.measureText(text).width || 1
        const sx = ((x1 - x0) * props.w) / natural
        return (
          <span
            key={i}
            className="ocr-line"
            style={{
              left: `${x0 * 100}%`,
              top: `${y0 * 100}%`,
              fontSize: `${fontPx}px`,
              transform: `scaleX(${sx})`
            }}
          >
            {text + ' '}
          </span>
        )
      })}
    </div>
  )
})

// ------------------------------------------------------------------ Barra da seleção

function SelectionToolbar(props: {
  pending: PendingSel
  onCategory: (ids: string[]) => void
  onPlain: (colorId: string) => void
  onClose: () => void
}): ReactNode {
  const data = useStore((s) => s.data)!
  const [plain, setPlain] = useState(false)
  // Várias categorias: o mesmo trecho (um registro só) aparece em todas, com comentário compartilhado.
  const [multi, setMulti] = useState<string[] | null>(null)
  const colorOf = (id: string | null): string | undefined => data.colors.find((c) => c.id === id)?.hex
  const ref = useRef<HTMLDivElement>(null)
  const [left, setLeft] = useState(props.pending.x)
  useLayoutEffect(() => {
    const el = ref.current
    const parent = el?.parentElement
    if (!el || !parent) return
    const max = parent.clientWidth - el.offsetWidth - 8
    setLeft(Math.max(8, Math.min(props.pending.x - el.offsetWidth / 2, max)))
  }, [props.pending.x, plain, multi !== null])
  return (
    <div
      ref={ref}
      className="sel-toolbar"
      style={{ left, top: props.pending.y }}
      onMouseDown={(e) => e.preventDefault()}
      role="toolbar"
      aria-label="Classificar seleção"
    >
      <div className="sel-head">
        <span>{props.pending.anchor.area ? 'Área marcada — enviar para:' : 'Enviar trecho para:'}</span>
        <button className="icon-btn" onClick={props.onClose} aria-label="Fechar">
          <Icon name="close" size={13} />
        </button>
      </div>
      {!plain ? (
        <>
          <div className="sel-cats">
            {data.categories
              .filter((c) => !c.hidden)
              .map((c) => {
                const on = multi?.includes(c.id) ?? false
                const order = multi ? multi.indexOf(c.id) : -1
                return (
                  <button
                    key={c.id}
                    className={`sel-cat ${on ? 'on' : ''}`}
                    aria-pressed={multi ? on : undefined}
                    onClick={() =>
                      multi ? setMulti(on ? multi.filter((x) => x !== c.id) : [...multi, c.id]) : props.onCategory([c.id])
                    }
                    title={c.name}
                  >
                    <span className="swatch big" style={{ background: colorOf(c.color_id) }}>
                      {on && <span className="sel-check">{order === 0 ? '★' : '✓'}</span>}
                    </span>
                    <span className="sel-cat-name">{c.name}</span>
                  </button>
                )
              })}
          </div>
          {multi ? (
            <div className="sel-multi-foot">
              <span className="muted small">
                {multi.length === 0 ? 'Escolha as categorias (a primeira é a principal ★).' : `${multi.length} categoria(s); ★ = principal`}
              </span>
              <span className="spacer" />
              <button className="btn tiny" onClick={() => setMulti(null)}>
                Cancelar
              </button>
              <button className="btn tiny primary" disabled={!multi.length} onClick={() => props.onCategory(multi)}>
                Enviar
              </button>
            </div>
          ) : (
            <div className="sel-links">
              <button className="link-btn small" onClick={() => setMulti([])}>
                Várias categorias…
              </button>
              <button className="link-btn small" onClick={() => setPlain(true)}>
                Só destacar (sem enviar para a tabela)…
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="muted small">Destaque comum: escolha a cor</div>
          <div className="sel-colors">
            {data.colors.map((c) => (
              <button
                key={c.id}
                className="swatch-only"
                style={{ background: c.hex }}
                title={c.name}
                aria-label={`Destacar com ${c.name}`}
                onClick={() => props.onPlain(c.id)}
              />
            ))}
          </div>
          <button className="link-btn small" onClick={() => setPlain(false)}>
            ← voltar às categorias
          </button>
        </>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Clique num destaque

function HighlightPopover(props: {
  h: Highlight
  x: number
  y: number
  excerpt: Excerpt | undefined
  showTable: boolean
  onClose: () => void
  onOpenExcerpt: (id: string) => void
}): ReactNode {
  const { h, excerpt } = props
  const data = useStore((s) => s.data)!
  const persist = useStore((s) => s.persist)
  const reload = useStore((s) => s.reload)
  const choose = useStore((s) => s.choose)
  const showToast = useStore((s) => s.showToast)
  const openSourceInReview = useStore((s) => s.openSourceInReview)
  const [linking, setLinking] = useState(false)
  const colorOf = (id: string | null): string | undefined => data.colors.find((c) => c.id === id)?.hex

  const run = async (op: () => Promise<unknown>, msg?: string): Promise<void> => {
    props.onClose()
    if (await persist(op)) {
      await reload()
      if (msg) showToast(msg)
    }
  }

  const removeLinked = async (): Promise<void> => {
    if (!excerpt) return
    const n = excerpt.category_ids.length
    const v = await choose({
      title: 'Remover marcação',
      message:
        'Você pode tirar só a marcação do PDF (o trecho, comentários e análises continuam na tabela) ou excluir o trecho inteiro' +
        (n > 1 ? `, que sai das ${n} categorias em que aparece` : '') +
        '. As duas opções podem ser desfeitas pela lixeira.',
      buttons: [
        { label: 'Cancelar', value: 'cancel' },
        { label: 'Excluir trecho e marcação', value: 'all', kind: 'danger' },
        { label: 'Remover só a marcação', value: 'mark', kind: 'primary' }
      ]
    })
    if (v === 'mark') await run(() => window.api.deleteHighlight(h.id), 'Marcação removida. O trecho continua na tabela.')
    if (v === 'all') await run(() => window.api.deleteExcerpt(excerpt.id), 'Trecho movido para a lixeira.')
  }

  return (
    <div className="hl-popover" style={{ left: Math.max(8, props.x - 160), top: props.y }} onMouseDown={(e) => e.preventDefault()}>
      <div className="sel-head">
        <span>{h.excerpt_id ? 'Trecho na tabela' : 'Destaque comum'}</span>
        <button className="icon-btn" onClick={props.onClose} aria-label="Fechar">
          <Icon name="close" size={13} />
        </button>
      </div>
      {h.text && <p className="hl-quote">{h.text.length > 180 ? h.text.slice(0, 180) + '…' : h.text}</p>}
      {excerpt ? (
        <>
          <div className="chips">
            {excerpt.category_ids.map((id) => {
              const c = data.categories.find((x) => x.id === id)
              return c ? (
                <span key={id} className="cat-chip">
                  <span className="swatch" style={{ background: colorOf(c.color_id) }} />
                  {c.name}
                </span>
              ) : null
            })}
          </div>
          {excerpt.comment && <p className="small muted">Comentário: {excerpt.comment}</p>}
          <div className="pop-actions">
            <button className="btn small primary" onClick={() => props.onOpenExcerpt(excerpt.id)}>
              Abrir trecho / categorias
            </button>
            <button
              className="btn small"
              onClick={() => {
                props.onClose()
                if (props.showTable) useStore.setState({ focusExcerptId: excerpt.id })
                else openSourceInReview(excerpt.source_id)
              }}
            >
              Ver na tabela
            </button>
            <button className="btn small danger ghost" onClick={() => void removeLinked()}>
              Remover…
            </button>
          </div>
        </>
      ) : linking ? (
        <div className="sel-cats">
          {data.categories
            .filter((c) => !c.hidden)
            .map((c) => (
              <button
                key={c.id}
                className="sel-cat"
                onClick={() => void run(() => window.api.linkHighlight(h.id, [c.id]), 'Trecho enviado para a tabela.')}
              >
                <span className="swatch big" style={{ background: colorOf(c.color_id) }} />
                <span className="sel-cat-name">{c.name}</span>
              </button>
            ))}
        </div>
      ) : (
        <>
          <div className="sel-colors">
            {data.colors.map((c) => (
              <button
                key={c.id}
                className={`swatch-only ${c.id === h.color_id ? 'selected' : ''}`}
                style={{ background: c.hex }}
                title={c.name}
                aria-label={`Mudar para ${c.name}`}
                onClick={() => void run(() => window.api.updateHighlightColor(h.id, c.id))}
              />
            ))}
          </div>
          <div className="pop-actions">
            <button className="btn small primary" onClick={() => setLinking(true)}>
              Enviar para a tabela…
            </button>
            <button
              className="btn small danger ghost"
              onClick={() => void run(() => window.api.deleteHighlight(h.id), 'Destaque removido (pode ser restaurado na lixeira).')}
            >
              Remover destaque
            </button>
          </div>
        </>
      )}
    </div>
  )
}
