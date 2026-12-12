import { create } from 'zustand'
import type {
  CategoryPatch,
  Excerpt,
  ExcerptPatch,
  FieldValue,
  NewExcerptInput,
  Project,
  ProjectData,
  ViewSettings
} from '@shared/types'
import { cleanError } from './util'

export const api = window.api

export type Area = 'projects' | 'library' | 'reader' | 'review' | 'themes' | 'drafts' | 'settings'

interface DialogRequest {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  resolve: (ok: boolean) => void
}

interface State {
  projects: Project[]
  projectId: string | null
  data: ProjectData | null
  area: Area
  focusSourceId: string | null
  loadError: string | null

  /** Indicador de salvamento: nunca mostra "Salvo" se a gravação falhou. */
  pending: number
  saveError: string | null
  failedOps: (() => Promise<unknown>)[]

  dialog: DialogRequest | null
  toast: string | null

  init(): Promise<void>
  setArea(area: Area): void
  openSourceInReview(sourceId: string): void
  clearFocus(): void
  selectProject(id: string): Promise<void>
  reload(): Promise<void>
  refreshProjects(): Promise<void>
  persist(op: () => Promise<unknown>): Promise<boolean>
  retryFailed(): Promise<void>
  confirm(req: Omit<DialogRequest, 'resolve'>): Promise<boolean>
  closeDialog(ok: boolean): void
  showToast(msg: string): void

  setSourceValue(sourceId: string, fieldId: string, value: FieldValue): void
  updateExcerpt(id: string, patch: ExcerptPatch): void
  setExcerptValue(id: string, fieldId: string, value: FieldValue): void
  setExcerptCategories(id: string, categoryIds: string[]): void
  createExcerpt(input: NewExcerptInput): Promise<Excerpt | null>
  updateCategory(id: string, patch: CategoryPatch): void
  updateView(patch: Partial<ViewSettings>): void
}

const LAST_PROJECT_KEY = 'minha-pesquisa:ultimo-projeto'

export const useStore = create<State>((set, get) => ({
  projects: [],
  projectId: null,
  data: null,
  area: 'review',
  focusSourceId: null,
  loadError: null,
  pending: 0,
  saveError: null,
  failedOps: [],
  dialog: null,
  toast: null,

  async init() {
    try {
      const projects = await api.listProjects()
      set({ projects })
      const last = localStorage.getItem(LAST_PROJECT_KEY)
      const pick = projects.find((p) => p.id === last) ?? projects[0]
      if (pick) await get().selectProject(pick.id)
      else set({ area: 'projects' })
    } catch (err) {
      set({ loadError: cleanError(err) })
    }
  },

  setArea(area) {
    set({ area })
  },

  openSourceInReview(sourceId) {
    set({ area: 'review', focusSourceId: sourceId })
  },

  clearFocus() {
    set({ focusSourceId: null })
  },

  async selectProject(id) {
    const data = await api.getProjectData(id)
    localStorage.setItem(LAST_PROJECT_KEY, id)
    set({ projectId: id, data, loadError: null })
  },

  async reload() {
    const { projectId } = get()
    if (!projectId) return
    try {
      const data = await api.getProjectData(projectId)
      set({ data })
    } catch (err) {
      set({ loadError: cleanError(err) })
    }
  },

  async refreshProjects() {
    set({ projects: await api.listProjects() })
  },

  async persist(op) {
    set((s) => ({ pending: s.pending + 1 }))
    try {
      await op()
      set((s) => ({ pending: s.pending - 1 }))
      return true
    } catch (err) {
      set((s) => ({ pending: s.pending - 1, saveError: cleanError(err), failedOps: [...s.failedOps, op] }))
      return false
    }
  },

  async retryFailed() {
    const ops = get().failedOps
    set({ failedOps: [], saveError: null })
    for (const op of ops) {
      const ok = await get().persist(op)
      if (!ok) return
    }
  },

  confirm(req) {
    return new Promise<boolean>((resolve) => set({ dialog: { ...req, resolve } }))
  },

  closeDialog(ok) {
    const d = get().dialog
    set({ dialog: null })
    d?.resolve(ok)
  },

  showToast(msg) {
    set({ toast: msg })
    setTimeout(() => {
      if (get().toast === msg) set({ toast: null })
    }, 3500)
  },

  // ---- Edições otimistas: a tela muda na hora; o conteúdo fica na tela mesmo se a gravação falhar.

  setSourceValue(sourceId, fieldId, value) {
    set((s) =>
      s.data
        ? {
            data: {
              ...s.data,
              sources: s.data.sources.map((src) =>
                src.id === sourceId ? { ...src, values: { ...src.values, [fieldId]: value } } : src
              )
            }
          }
        : {}
    )
    void get().persist(() => api.setSourceValue(sourceId, fieldId, value))
  },

  updateExcerpt(id, patch) {
    set((s) =>
      s.data
        ? { data: { ...s.data, excerpts: s.data.excerpts.map((e) => (e.id === id ? { ...e, ...patch } : e)) } }
        : {}
    )
    void get().persist(() => api.updateExcerpt(id, patch))
  },

  setExcerptValue(id, fieldId, value) {
    set((s) =>
      s.data
        ? {
            data: {
              ...s.data,
              excerpts: s.data.excerpts.map((e) =>
                e.id === id ? { ...e, values: { ...e.values, [fieldId]: value } } : e
              )
            }
          }
        : {}
    )
    void get().persist(() => api.setExcerptValue(id, fieldId, value))
  },

  setExcerptCategories(id, categoryIds) {
    set((s) =>
      s.data
        ? {
            data: {
              ...s.data,
              excerpts: s.data.excerpts.map((e) =>
                e.id === id ? { ...e, category_ids: categoryIds, primary_category_id: categoryIds[0] ?? null } : e
              )
            }
          }
        : {}
    )
    void get().persist(() => api.setExcerptCategories(id, categoryIds))
  },

  async createExcerpt(input) {
    let created: Excerpt | null = null
    const ok = await get().persist(async () => {
      created = await api.createExcerpt(input)
    })
    if (ok) await get().reload()
    return created
  },

  updateCategory(id, patch) {
    set((s) =>
      s.data
        ? { data: { ...s.data, categories: s.data.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) } }
        : {}
    )
    void get().persist(() => api.updateCategory(id, patch))
  },

  updateView(patch) {
    const { data, projectId } = get()
    if (!data || !projectId) return
    const view = { ...data.project.view, ...patch }
    set({ data: { ...data, project: { ...data.project, view } } })
    void get().persist(() => api.updateView(projectId, view))
  }
}))
