import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { openDb } from './db'
import { repo } from './repo'
import { autoBackupIfDue, backupNow, dataInfo, ensureDirs, paths, restoreBackup } from './backup'
import { attachPdf, createSourceFromPdf, describePdf, pickPdf, readPdf } from './files'
import { lookupDoi, saveExport } from './external'
import { exportDraftDocx, exportDraftPdf } from './draftExport'
import { ocrPage, stopOcr } from './ocr'
import { API_METHODS, type ApiMethod } from '@shared/types'

// Permite rodar com uma pasta de dados separada (testes automatizados).
if (process.env.MP_USER_DATA) app.setPath('userData', process.env.MP_USER_DATA)

app.setName('Minha Pesquisa')

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    title: 'Minha Pesquisa',
    backgroundColor: '#f7f6f3',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true
    }
  })
  mainWindow.on('ready-to-show', () => mainWindow?.show())
  // Links externos abrem no navegador do sistema.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  else mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
}

const handlers: Record<ApiMethod, (...args: never[]) => unknown> = {
  ...(repo as unknown as Record<ApiMethod, (...args: never[]) => unknown>),
  dataInfo: () => dataInfo(),
  backupNow: () => backupNow(mainWindow),
  restoreBackup: () => restoreBackup(mainWindow),
  // MP_TEST_PICK_PDF: usado só pelo roteiro de verificação automática, no lugar da janela de escolha.
  pickPdf: (projectId: string) =>
    process.env.MP_TEST_PICK_PDF ? describePdf(process.env.MP_TEST_PICK_PDF, projectId) : pickPdf(mainWindow, projectId),
  attachPdf: (sourceId: string, path: string, name: string) => attachPdf(sourceId, path, name),
  createSourceFromPdf: (projectId: string, path: string, name: string) => createSourceFromPdf(projectId, path, name),
  readPdf: (fileId: string) => readPdf(fileId),
  lookupDoi: (doi: string) => lookupDoi(doi),
  ocrPage: (fileId: string, page: number, png: Uint8Array) => ocrPage(fileId, page, png),
  saveExport: (file: Parameters<typeof saveExport>[1]) => saveExport(mainWindow, file),
  exportDraftDocx: (name: string, content: unknown) => exportDraftDocx(mainWindow, name, content),
  exportDraftPdf: (name: string, html: string) => exportDraftPdf(mainWindow, name, html)
} as unknown as Record<ApiMethod, (...args: never[]) => unknown>

ipcMain.handle('api', async (_e, method: ApiMethod, args: unknown[]) => {
  if (!API_METHODS.includes(method)) throw new Error(`Método desconhecido: ${method}`)
  const fn = handlers[method] as (...a: unknown[]) => unknown
  return await fn(...args)
})

app.whenReady().then(() => {
  ensureDirs()
  openDb(paths.dbFile)
  if (repo.listProjects().length === 0) {
    repo.createProject('Exemplo — IA e equilíbrio de poder (dados fictícios)', true)
  }
  try {
    autoBackupIfDue()
  } catch (err) {
    console.error('Falha no backup automático', err)
  }
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => void stopOcr())

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
