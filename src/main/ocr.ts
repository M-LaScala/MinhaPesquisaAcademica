// Reconhecimento de texto (OCR) de páginas digitalizadas, feito no computador (sem internet).
// Os dados de idioma (português + inglês) vêm junto com o app, em node_modules/@tesseract.js-data.
import { app } from 'electron'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createWorker, OEM, type Worker } from 'tesseract.js'
import type { OcrLine, OcrPage } from '@shared/types'
import { putPageText } from './repo'
import { tx } from './db'

let workerP: Promise<Worker> | null = null

/** Junta os dados de idioma (português e inglês) numa pasta local do app, de onde o OCR lê sem internet. */
function langDir(): string {
  const dir = join(app.getPath('userData'), 'ocr-idiomas')
  mkdirSync(dir, { recursive: true })
  for (const code of ['por', 'eng']) {
    const target = join(dir, `${code}.traineddata.gz`)
    if (existsSync(target)) continue
    const pkg = dirname(require.resolve(`@tesseract.js-data/${code}/package.json`)).replace('app.asar', 'app.asar.unpacked')
    // Modelos "best_int" (LSTM): bons para texto impresso e bem menores que os completos.
    copyFileSync(join(pkg, '4.0.0_best_int', `${code}.traineddata.gz`), target)
  }
  return dir
}

function worker(): Promise<Worker> {
  if (!workerP) {
    workerP = createWorker('por+eng', OEM.LSTM_ONLY, {
      langPath: langDir(),
      cacheMethod: 'none',
      gzip: true,
      // Sem isto, um erro do OCR vira "Uncaught Exception" e o app mostra a janela de erro do sistema.
      // Com ele, o erro só rejeita a tarefa e o leitor mostra o aviso.
      errorHandler: (err: unknown) => console.error('[ocr]', err)
    }).catch((err) => {
      workerP = null
      throw err
    })
  }
  return workerP
}

/** Lê a largura/altura do PNG (cabeçalho IHDR). */
function pngSize(png: Uint8Array): { w: number; h: number } {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength)
  return { w: v.getUint32(16), h: v.getUint32(20) }
}

export async function ocrPage(fileId: string, page: number, png: Uint8Array): Promise<OcrPage> {
  const w = await worker()
  const { w: W, h: H } = pngSize(png)
  const r = await w.recognize(Buffer.from(png), {}, { blocks: true, text: true })
  const lines: OcrLine[] = []
  for (const b of r.data.blocks ?? []) {
    for (const p of b.paragraphs) {
      for (const l of p.lines) {
        const words = l.words
          .filter((wd) => wd.text.trim() && wd.confidence > 20)
          .map((wd) => ({
            t: wd.text,
            x: wd.bbox.x0 / W,
            y: wd.bbox.y0 / H,
            w: (wd.bbox.x1 - wd.bbox.x0) / W,
            h: (wd.bbox.y1 - wd.bbox.y0) / H
          }))
        if (words.length) lines.push({ words })
      }
    }
  }
  const text = lines.map((l) => l.words.map((wd) => wd.t).join(' ')).join('\n')
  tx(() => putPageText(fileId, page, 'ocr', text, lines))
  return { page, lines }
}

export async function stopOcr(): Promise<void> {
  const w = workerP
  workerP = null
  if (w) await (await w).terminate()
}
