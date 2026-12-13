// PDFs anexados: copiados para a pasta de dados do app (nome = hash do conteúdo).
import { dialog, type BrowserWindow } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { all, get, run, tx } from './db'
import { paths } from './backup'
import { repo } from './repo'
import type { PickedPdf, Source, SourceFile } from '@shared/types'

function sha256Of(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

/** Escolhe um PDF e avisa se o mesmo arquivo já está no projeto (não substitui nem une nada sozinho). */
export async function pickPdf(win: BrowserWindow | null, projectId: string): Promise<PickedPdf | null> {
  const opts = {
    title: 'Escolher PDF',
    properties: ['openFile' as const],
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  }
  const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  if (res.canceled || res.filePaths.length === 0) return null
  return describePdf(res.filePaths[0], projectId)
}

export function describePdf(path: string, projectId: string): PickedPdf {
  const sha = sha256Of(path)
  const titleField = get<{ id: string }>(
    "SELECT id FROM field_defs WHERE project_id = ? AND role = 'title' AND deleted_at IS NULL",
    projectId
  )?.id
  const duplicates = all<{ source_id: string }>(
    `SELECT f.source_id FROM source_files f JOIN sources s ON s.id = f.source_id
     WHERE f.sha256 = ? AND s.project_id = ? AND f.deleted_at IS NULL AND s.deleted_at IS NULL`,
    sha,
    projectId
  ).map((d) => {
    const v = titleField
      ? get<{ value_json: string }>('SELECT value_json FROM source_values WHERE source_id = ? AND field_id = ?', d.source_id, titleField)
      : undefined
    return { source_id: d.source_id, title: v ? String(JSON.parse(v.value_json)) : 'Fonte sem título' }
  })
  return { path, name: basename(path), size: statSync(path).size, sha256: sha, duplicates }
}

function storeFile(path: string): { stored: string; sha: string; size: number } {
  const sha = sha256Of(path)
  const stored = `${sha}.pdf`
  const target = join(paths.filesDir, stored)
  if (!existsSync(target)) copyFileSync(path, target)
  return { stored, sha, size: statSync(target).size }
}

export function attachPdf(sourceId: string, path: string, originalName: string): SourceFile {
  const active = get('SELECT 1 FROM source_files WHERE source_id = ? AND deleted_at IS NULL', sourceId)
  if (active) {
    throw new Error(
      'Esta fonte já tem um PDF. Para uma nova versão, cadastre uma nova fonte: o arquivo anterior e suas marcações ficam preservados.'
    )
  }
  const { stored, sha, size } = storeFile(path)
  const id = randomUUID()
  const t = new Date().toISOString()
  run(
    'INSERT INTO source_files (id, source_id, stored_name, original_name, sha256, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id,
    sourceId,
    stored,
    originalName,
    sha,
    size,
    t
  )
  return {
    id,
    source_id: sourceId,
    original_name: originalName,
    sha256: sha,
    size,
    page_count: null,
    has_text: null,
    last_page: null,
    created_at: t,
    indexed_pages: 0,
    ocr_pages: 0
  }
}

export function createSourceFromPdf(
  projectId: string,
  path: string,
  originalName: string
): { source: Source; file: SourceFile } {
  return tx(() => {
    const source = repo.createSource(projectId)
    const file = attachPdf(source.id, path, originalName)
    return { source, file }
  })
}

export function readPdf(fileId: string): Uint8Array {
  const f = get<{ stored_name: string }>('SELECT stored_name FROM source_files WHERE id = ?', fileId)
  if (!f) throw new Error('Arquivo não encontrado')
  const full = join(paths.filesDir, f.stored_name)
  if (!existsSync(full)) throw new Error('O arquivo PDF não está mais na pasta de dados. Restaure um backup ou anexe-o novamente.')
  return new Uint8Array(readFileSync(full))
}
