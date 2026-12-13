// Comunicação com o mundo de fora: busca por DOI e gravação de arquivos exportados.
import { dialog, type BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import { fromCrossref, normalizeDoi, type DoiLookup } from '@shared/crossref'
import type { BackupResult, ExportFile, SheetCell } from '@shared/types'

export async function lookupDoi(input: string): Promise<DoiLookup> {
  const doi = normalizeDoi(input)
  if (!doi) throw new Error('Não parece um DOI válido (ex.: 10.1590/abcd.2020.123).')
  // Só para o roteiro de verificação automática: resposta fixa, sem internet.
  if (process.env.MP_TEST_DOI_FIXTURE) {
    return fromCrossref(JSON.parse(readFileSync(process.env.MP_TEST_DOI_FIXTURE, 'utf8')).message)
  }
  let res: Response
  try {
    res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
      headers: { 'User-Agent': 'MinhaPesquisa/0.1 (aplicativo pessoal de pesquisa acadêmica)' },
      signal: AbortSignal.timeout(15000)
    })
  } catch {
    throw new Error('Sem conexão com o Crossref agora. Verifique a internet ou preencha manualmente.')
  }
  if (res.status === 404) throw new Error('DOI não encontrado no Crossref. Confira o número ou preencha manualmente.')
  if (!res.ok) throw new Error(`O Crossref respondeu com erro (${res.status}). Tente de novo mais tarde.`)
  const body = (await res.json()) as { message: Parameters<typeof fromCrossref>[0] }
  return fromCrossref(body.message)
}

const argb = (hex: string | undefined): string | undefined => (hex ? `FF${hex.replace('#', '').toUpperCase()}` : undefined)

function styleCell(cell: ExcelJS.Cell, c: SheetCell): void {
  if (c.rich && c.rich.length) {
    cell.value = { richText: c.rich.map((s) => ({ text: s.t, font: { bold: !!s.b, name: 'Arial', size: 10 } })) }
  } else {
    cell.value = c.v
  }
  cell.alignment = { vertical: 'middle', wrapText: c.wrap !== false, horizontal: c.center ? 'center' : 'left' }
  cell.font = { name: 'Arial', size: 10, bold: !!c.bold, color: c.color ? { argb: argb(c.color) } : undefined }
  if (c.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(c.fill) } }
  cell.border = {
    top: { style: 'thin', color: { argb: 'FFBFBFBF' } },
    left: { style: 'thin', color: { argb: 'FFBFBFBF' } },
    bottom: { style: c.blockEnd ? 'medium' : 'thin', color: { argb: c.blockEnd ? 'FF7F7F7F' : 'FFBFBFBF' } },
    right: { style: 'thin', color: { argb: 'FFBFBFBF' } }
  }
}

async function buildXlsx(file: ExportFile): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Minha Pesquisa'
  wb.created = new Date()
  for (const spec of file.sheets ?? []) {
    const ws = wb.addWorksheet(spec.name.slice(0, 31).replace(/[\\/*?:[\]]/g, ' '))
    spec.widths.forEach((w, i) => (ws.getColumn(i + 1).width = w))
    const rows = [...spec.header, ...spec.body]
    rows.forEach((r, ri) => {
      r.forEach((c, ci) => {
        if (c) styleCell(ws.getCell(ri + 1, ci + 1), c)
      })
    })
    for (const m of spec.merges) {
      if (m.r1 === m.r2 && m.c1 === m.c2) continue
      ws.mergeCells(m.r1, m.c1, m.r2, m.c2)
    }
    if (spec.freeze) ws.views = [{ state: 'frozen', xSplit: spec.freeze.cols, ySplit: spec.freeze.rows }]
  }
  return Buffer.from(await wb.xlsx.writeBuffer())
}

export async function saveExport(win: BrowserWindow | null, file: ExportFile): Promise<BackupResult> {
  const ext = file.kind
  let target: string | undefined
  if (process.env.MP_TEST_EXPORT_DIR) {
    target = join(process.env.MP_TEST_EXPORT_DIR, `${file.defaultName}.${ext}`)
  } else {
    const opts = {
      title: 'Salvar exportação',
      defaultPath: `${file.defaultName}.${ext}`,
      filters: [ext === 'xlsx' ? { name: 'Planilha Excel', extensions: ['xlsx'] } : { name: 'CSV', extensions: ['csv'] }]
    }
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return { ok: false, canceled: true }
    target = r.filePath
  }
  if (ext === 'xlsx') writeFileSync(target, await buildXlsx(file))
  // BOM para o Excel reconhecer acentos ao abrir o CSV.
  else writeFileSync(target, '﻿' + (file.text ?? ''), 'utf8')
  return { ok: true, path: target }
}
