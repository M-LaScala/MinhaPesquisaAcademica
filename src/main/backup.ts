// Backup completo e restaurável: banco + arquivos (PDFs) + manifesto, num único .zip.
import { app, dialog, type BrowserWindow } from 'electron'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, copyFileSync, cpSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import AdmZip from 'adm-zip'
import { closeDb, getDb, getMeta, openDb, setMeta } from './db'
import type { BackupResult, DataInfo } from '@shared/types'

export const paths = {
  get dataDir(): string {
    return join(app.getPath('userData'), 'dados')
  },
  get dbFile(): string {
    return join(this.dataDir, 'minha-pesquisa.sqlite')
  },
  get filesDir(): string {
    return join(this.dataDir, 'arquivos')
  },
  get autoBackupDir(): string {
    return join(this.dataDir, 'backups-automaticos')
  }
}

export function ensureDirs(): void {
  for (const d of [paths.dataDir, paths.filesDir, paths.autoBackupDir]) mkdirSync(d, { recursive: true })
}

function stamp(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** Gera o .zip no caminho indicado. A cópia do banco é consistente (VACUUM INTO). */
function writeBackup(target: string): void {
  const snap = join(tmpdir(), `minha-pesquisa-snap-${Date.now()}.sqlite`)
  try {
    getDb().prepare('VACUUM INTO ?').run(snap)
    const zip = new AdmZip()
    zip.addLocalFile(snap, '', 'minha-pesquisa.sqlite')
    if (existsSync(paths.filesDir)) zip.addLocalFolder(paths.filesDir, 'arquivos')
    zip.addFile(
      'manifesto.json',
      Buffer.from(
        JSON.stringify(
          { app: 'Minha Pesquisa', versao_app: app.getVersion(), criado_em: new Date().toISOString(), formato: 1 },
          null,
          2
        )
      )
    )
    zip.writeZip(target)
  } finally {
    rmSync(snap, { force: true })
  }
}

/** Backup automático diário, mantendo os 10 mais recentes. */
export function autoBackupIfDue(): void {
  const last = getMeta('last_auto_backup')
  if (last && Date.now() - new Date(last).getTime() < 20 * 60 * 60 * 1000) return
  writeAutoBackup('auto')
}

function writeAutoBackup(prefix: string): string {
  ensureDirs()
  const target = join(paths.autoBackupDir, `${prefix} ${stamp()}.zip`)
  writeBackup(target)
  setMeta('last_auto_backup', new Date().toISOString())
  const files = readdirSync(paths.autoBackupDir)
    .filter((f) => f.endsWith('.zip') && f.startsWith('auto '))
    .map((f) => ({ f, t: statSync(join(paths.autoBackupDir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t)
  for (const old of files.slice(10)) rmSync(join(paths.autoBackupDir, old.f), { force: true })
  return target
}

export function dataInfo(): DataInfo {
  return {
    dataDir: paths.dataDir,
    dbFile: paths.dbFile,
    autoBackupDir: paths.autoBackupDir,
    lastAutoBackup: getMeta('last_auto_backup')
  }
}

export async function backupNow(win: BrowserWindow | null): Promise<BackupResult> {
  const opts = {
    title: 'Salvar backup completo',
    defaultPath: join(app.getPath('documents'), `Minha Pesquisa - backup ${stamp()}.zip`),
    filters: [{ name: 'Backup (.zip)', extensions: ['zip'] }]
  }
  const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  if (res.canceled || !res.filePath) return { ok: false, canceled: true }
  writeBackup(res.filePath)
  return { ok: true, path: res.filePath }
}

export async function restoreBackup(win: BrowserWindow | null): Promise<BackupResult> {
  const openOpts = {
    title: 'Escolher backup para restaurar',
    properties: ['openFile' as const],
    filters: [{ name: 'Backup (.zip)', extensions: ['zip'] }]
  }
  const res = win ? await dialog.showOpenDialog(win, openOpts) : await dialog.showOpenDialog(openOpts)
  if (res.canceled || res.filePaths.length === 0) return { ok: false, canceled: true }
  const file = res.filePaths[0]

  const zip = new AdmZip(file)
  if (!zip.getEntry('minha-pesquisa.sqlite')) throw new Error('Este arquivo não é um backup do Minha Pesquisa.')

  const confirmOpts = {
    type: 'warning' as const,
    buttons: ['Cancelar', 'Restaurar'],
    defaultId: 0,
    cancelId: 0,
    title: 'Restaurar backup',
    message: 'Substituir os dados atuais pelo backup escolhido?',
    detail:
      'Antes de restaurar, uma cópia dos dados atuais será salva automaticamente em "backups-automaticos", para você poder voltar atrás.'
  }
  const confirm = win ? await dialog.showMessageBox(win, confirmOpts) : await dialog.showMessageBox(confirmOpts)
  if (confirm.response !== 1) return { ok: false, canceled: true }

  // Cópia de segurança do estado atual antes de qualquer mudança.
  writeAutoBackup('antes de restaurar')

  const staging = join(tmpdir(), `minha-pesquisa-restore-${Date.now()}`)
  zip.extractAllTo(staging, true)
  closeDb()
  try {
    for (const suffix of ['', '-wal', '-shm']) rmSync(paths.dbFile + suffix, { force: true })
    copyFileSync(join(staging, 'minha-pesquisa.sqlite'), paths.dbFile)
    rmSync(paths.filesDir, { recursive: true, force: true })
    if (existsSync(join(staging, 'arquivos'))) cpSync(join(staging, 'arquivos'), paths.filesDir, { recursive: true })
    ensureDirs()
  } finally {
    openDb(paths.dbFile)
    rmSync(staging, { recursive: true, force: true })
  }
  return { ok: true, path: file }
}
