// Exporta rascunhos: Word (.docx, abre bem no Google Docs) e PDF (impressão do HTML do editor).
import { BrowserWindow, dialog } from 'electron'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type IRunOptions,
  type ParagraphChild
} from 'docx'
import type { BackupResult } from '@shared/types'

interface PMNode {
  type: string
  text?: string
  attrs?: Record<string, unknown>
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  content?: PMNode[]
}

const ALIGN: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED
}

const hex = (c: unknown): string | undefined => {
  if (typeof c !== 'string') return undefined
  const m = c.match(/^#?([0-9a-f]{6})$/i)
  return m ? m[1].toUpperCase() : undefined
}

/** '12pt' / '16px' → meio-pontos do Word. */
function halfPoints(size: unknown): number | undefined {
  if (typeof size !== 'string') return undefined
  const n = parseFloat(size)
  if (!n) return undefined
  return Math.round((size.endsWith('px') ? n * 0.75 : n) * 2)
}

function runOptions(marks: PMNode['marks']): Partial<IRunOptions> {
  const o: Record<string, unknown> = {}
  for (const m of marks ?? []) {
    if (m.type === 'bold') o.bold = true
    if (m.type === 'italic') o.italics = true
    if (m.type === 'underline') o.underline = {}
    if (m.type === 'strike') o.strike = true
    if (m.type === 'textStyle') {
      if (typeof m.attrs?.fontFamily === 'string') o.font = String(m.attrs.fontFamily).split(',')[0].replace(/['"]/g, '').trim()
      const hp = halfPoints(m.attrs?.fontSize)
      if (hp) o.size = hp
      const c = hex(m.attrs?.color)
      if (c) o.color = c
    }
    if (m.type === 'highlight') {
      const c = hex(m.attrs?.color) ?? 'FFF59D'
      o.shading = { type: ShadingType.CLEAR, color: 'auto', fill: c }
    }
  }
  return o as Partial<IRunOptions>
}

function inline(nodes: PMNode[] | undefined): ParagraphChild[] {
  const out: ParagraphChild[] = []
  for (const n of nodes ?? []) {
    if (n.type === 'text') out.push(new TextRun({ text: n.text ?? '', ...runOptions(n.marks) }))
    else if (n.type === 'hardBreak') out.push(new TextRun({ break: 1 }))
    else if (n.type === 'citation') {
      const a = n.attrs ?? {}
      const text = String(a.text ?? '')
      const cite = String(a.cite ?? '')
      const base = runOptions(n.marks)
      if (a.kind === 'literal') {
        out.push(new TextRun({ text: `“${text}” (${cite})`, ...base }))
      } else if (a.kind === 'comentario') {
        // Comentário próprio: identificado como nota, em cinza, para não ser confundido com citação.
        out.push(new TextRun({ text: `[Comentário sobre ${cite}: ${text}]`, ...base, italics: true, color: '6B6963' }))
      } else {
        out.push(new TextRun({ text: `${text} (${cite})`, ...base }))
      }
    }
  }
  return out
}

function paragraph(n: PMNode, extra: Record<string, unknown> = {}): Paragraph {
  const a = n.attrs ?? {}
  const lh = parseFloat(String(a.lineHeight ?? '')) || undefined
  return new Paragraph({
    children: inline(n.content),
    alignment: ALIGN[String(a.textAlign ?? '')] ?? undefined,
    spacing: { after: 120, ...(lh ? { line: Math.round(240 * lh) } : {}) },
    ...extra
  })
}

function blocks(nodes: PMNode[] | undefined, ctx: { list?: { kind: 'bullet' | 'ordered'; level: number; ref: string } } = {}): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = []
  for (const n of nodes ?? []) {
    switch (n.type) {
      case 'paragraph':
        if (ctx.list) {
          out.push(
            paragraph(
              n,
              ctx.list.kind === 'bullet'
                ? { bullet: { level: ctx.list.level } }
                : { numbering: { reference: ctx.list.ref, level: ctx.list.level } }
            )
          )
        } else out.push(paragraph(n))
        break
      case 'heading': {
        const level = Number(n.attrs?.level ?? 1)
        const h = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3][Math.min(2, level - 1)]
        out.push(paragraph(n, { heading: h }))
        break
      }
      case 'blockquote':
        for (const b of blocks(n.content, ctx)) {
          out.push(b)
        }
        break
      case 'bulletList':
      case 'orderedList': {
        const level = ctx.list ? ctx.list.level + 1 : 0
        const ref = n.type === 'orderedList' ? `num-${numCounter++}` : 'bullet'
        if (n.type === 'orderedList') numRefs.push(ref)
        for (const item of n.content ?? []) {
          out.push(...blocks(item.content, { list: { kind: n.type === 'bulletList' ? 'bullet' : 'ordered', level, ref } }))
        }
        break
      }
      case 'horizontalRule':
        out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'BFBFBF', space: 1 } } }))
        break
      case 'table':
        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: (n.content ?? []).map(
              (row) =>
                new TableRow({
                  children: (row.content ?? []).map(
                    (cell) =>
                      new TableCell({
                        columnSpan: Number(cell.attrs?.colspan ?? 1),
                        rowSpan: Number(cell.attrs?.rowspan ?? 1),
                        shading: cell.type === 'tableHeader' ? { type: ShadingType.CLEAR, color: 'auto', fill: 'EFEEEA' } : undefined,
                        children: (() => {
                          const inner = blocks(cell.content).filter((b): b is Paragraph => b instanceof Paragraph)
                          return inner.length ? inner : [new Paragraph('')]
                        })()
                      })
                  )
                })
            )
          })
        )
        out.push(new Paragraph(''))
        break
      default:
        if (n.content) out.push(...blocks(n.content, ctx))
    }
  }
  return out
}

let numCounter = 0
let numRefs: string[] = []

export function draftToDocx(content: unknown): Document {
  numCounter = 0
  numRefs = []
  const children = blocks((content as PMNode).content)
  return new Document({
    creator: 'Minha Pesquisa',
    styles: {
      default: { document: { run: { font: 'Times New Roman', size: 24 }, paragraph: { spacing: { line: 360 } } } }
    },
    numbering: {
      config: numRefs.map((ref) => ({
        reference: ref,
        levels: [0, 1, 2, 3].map((level) => ({
          level,
          format: LevelFormat.DECIMAL,
          text: `%${level + 1}.`,
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } }
        }))
      }))
    },
    sections: [
      {
        properties: { page: { margin: { top: 1701, left: 1701, bottom: 1134, right: 1134 } } },
        children: children.length ? children : [new Paragraph('')]
      }
    ]
  })
}

async function targetPath(win: BrowserWindow | null, name: string, ext: 'docx' | 'pdf'): Promise<string | null> {
  if (process.env.MP_TEST_EXPORT_DIR) return join(process.env.MP_TEST_EXPORT_DIR, `${name}.${ext}`)
  const opts = {
    title: ext === 'docx' ? 'Exportar para Word' : 'Exportar para PDF',
    defaultPath: `${name}.${ext}`,
    filters: [ext === 'docx' ? { name: 'Documento do Word', extensions: ['docx'] } : { name: 'PDF', extensions: ['pdf'] }]
  }
  const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  return r.canceled || !r.filePath ? null : r.filePath
}

export async function exportDraftDocx(win: BrowserWindow | null, name: string, content: unknown): Promise<BackupResult> {
  const path = await targetPath(win, name, 'docx')
  if (!path) return { ok: false, canceled: true }
  writeFileSync(path, await Packer.toBuffer(draftToDocx(content)))
  return { ok: true, path }
}

export async function exportDraftPdf(win: BrowserWindow | null, name: string, html: string): Promise<BackupResult> {
  const path = await targetPath(win, name, 'pdf')
  if (!path) return { ok: false, canceled: true }
  const printer = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, javascript: false }
  })
  try {
    await printer.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    const pdf = await printer.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: { top: 1.18, bottom: 0.79, left: 1.18, right: 0.79 }
    })
    writeFileSync(path, pdf)
  } finally {
    printer.destroy()
  }
  return { ok: true, path }
}
