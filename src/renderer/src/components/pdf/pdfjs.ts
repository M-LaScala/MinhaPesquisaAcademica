// Configuração única do pdf.js (worker e recursos locais) e utilitários de leitura de texto.
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const asset = (p: string): string => new URL(`./pdfjs/${p}/`, window.location.href).href

export { pdfjs }

export function openPdf(bytes: Uint8Array): ReturnType<typeof pdfjs.getDocument> {
  return pdfjs.getDocument({
    data: bytes,
    cMapUrl: asset('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: asset('standard_fonts'),
    wasmUrl: asset('wasm'),
    iccUrl: asset('iccs')
  } as Parameters<typeof pdfjs.getDocument>[0])
}

/** Texto das primeiras páginas (para achar DOI) e metadados do arquivo. */
export async function readPdfHead(fileId: string, pages = 3): Promise<{ text: string; title: string }> {
  const task = openPdf(await window.api.readPdf(fileId))
  try {
    const doc = await task.promise
    const parts: string[] = []
    for (let i = 1; i <= Math.min(pages, doc.numPages); i++) {
      const tc = await (await doc.getPage(i)).getTextContent()
      parts.push(tc.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join(''))
    }
    const meta = await doc.getMetadata().catch(() => null)
    const info = (meta?.info ?? {}) as { Title?: string }
    return { text: parts.join('\n'), title: typeof info.Title === 'string' ? info.Title.trim() : '' }
  } finally {
    void task.destroy()
  }
}

type Doc = Awaited<ReturnType<typeof openPdf>['promise']>

/** Texto de uma página, com quebras de linha. */
export async function pageText(doc: Doc, n: number): Promise<string> {
  const tc = await (await doc.getPage(n)).getTextContent()
  return tc.items
    .map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : '') : ''))
    .join('')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

/** Guarda o texto de todas as páginas para a busca no texto integral. Devolve se há texto nas primeiras páginas. */
export async function indexDoc(fileId: string, doc: Doc, isCancelled: () => boolean = () => false): Promise<boolean | null> {
  const pages: { page: number; text: string }[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    if (isCancelled()) return null
    pages.push({ page: n, text: await pageText(doc, n) })
  }
  await window.api.savePageTexts(fileId, pages)
  return pages.slice(0, 3).some((p) => p.text.length > 0)
}

/** Abre um PDF só para preparar a busca (sem mostrar). */
export async function indexFile(fileId: string, isCancelled?: () => boolean): Promise<void> {
  const task = openPdf(await window.api.readPdf(fileId))
  try {
    const doc = await task.promise
    const hasText = await indexDoc(fileId, doc, isCancelled)
    if (hasText !== null) await window.api.setFileInfo(fileId, doc.numPages, hasText)
  } finally {
    void task.destroy()
  }
}

/** Desenha a página em alta resolução e devolve o PNG (para o OCR). */
export async function renderPagePng(doc: Doc, n: number, scale = 2.5): Promise<Uint8Array> {
  const page = await doc.getPage(n)
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.floor(viewport.width)
  canvas.height = Math.floor(viewport.height)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, viewport }).promise
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao gerar imagem'))), 'image/png'))
  return new Uint8Array(await blob.arrayBuffer())
}
