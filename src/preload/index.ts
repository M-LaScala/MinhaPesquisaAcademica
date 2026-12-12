import { contextBridge, ipcRenderer } from 'electron'
import { API_METHODS, type Api } from '@shared/types'

const api = Object.fromEntries(
  API_METHODS.map((m) => [m, (...args: unknown[]) => ipcRenderer.invoke('api', m, args)])
) as unknown as Api

contextBridge.exposeInMainWorld('api', api)
contextBridge.exposeInMainWorld('platform', process.platform)
