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
