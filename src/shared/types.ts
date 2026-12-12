// Tipos compartilhados entre o processo principal (banco) e a interface.

export type FieldLevel = 'source' | 'excerpt'
export type FieldType =
  | 'text'
  | 'longtext'
  | 'authors'
  | 'select'
  | 'yesno'
  | 'date'
  | 'url'
  | 'reference'

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: 'Texto curto',
  longtext: 'Texto longo',
  authors: 'Lista de autores',
  select: 'Menu de opções',
  yesno: 'Sim / Não',
  date: 'Data (aceita incompleta)',
  url: 'Link',
  reference: 'Referência calculada'
}

/** Função interna de um campo. Independe do nome visível (renomear não quebra a referência). */
export type FieldRole =
  | 'title'
  | 'subtitle'
  | 'authors'
  | 'journal'
  | 'publisher'
  | 'place'
  | 'volume'
  | 'issue'
  | 'edition'
  | 'pages'
  | 'pub_date'
  | 'jurisdiction'
  | 'organ'
  | 'subdivision'
  | 'link'
  | 'doi'
  | 'access_date'
  | 'source_type'
  | 'reference'
  | 'read_status'
  | 'discard_reason'

/** Papéis usados pelo formatador de referências: avisar antes de remover. */
export const BIBLIO_ROLES: FieldRole[] = [
  'title',
  'subtitle',
  'authors',
  'journal',
  'publisher',
  'place',
  'volume',
  'issue',
  'edition',
  'pages',
  'pub_date',
  'jurisdiction',
  'organ',
  'subdivision',
  'link',
  'doi',
  'access_date',
  'source_type'
]

export interface ViewSettings {
  /** Subcolunas de trecho ocultas em todas as categorias (ex.: 'synthesis'). */
  hiddenSubfields: string[]
  /** Larguras de coluna definidas pela usuária (chave = id da coluna). */
  colWidths: Record<string, number>
}

export interface Project {
  id: string
  name: string
  created_at: string
  updated_at: string
  view: ViewSettings
}

export interface Color {
  id: string
  name: string
  hex: string
  position: number
}

export interface Category {
  id: string
  name: string
  color_id: string | null
  position: number
  hidden: boolean
  collapsed: boolean
}

export interface FieldDef {
  id: string
  level: FieldLevel
  name: string
  type: FieldType
  role: FieldRole | null
  position: number
  hidden: boolean
}

/** Item de uma lista de opções. list_key = id do campo (menus) ou 'objectives'. */
export interface OptionItem {
  id: string
  list_key: string
  name: string
  position: number
}

export interface Author {
  family: string
  given: string
  /** Autoria institucional (ex.: BRASIL. Ministério...). Nesse caso só `family` é usado. */
  org?: boolean
}

/** Data que pode ser incompleta: nunca inventar dia ou mês. */
export interface PartialDate {
  y?: number
  m?: number
  d?: number
}

export type FieldValue = string | Author[] | PartialDate | null

export interface Source {
  id: string
  created_at: string
  values: Record<string, FieldValue>
}

export interface Excerpt {
  id: string
  source_id: string
  page_start: number | null
  page_end: number | null
  printed_page: string | null
  sort_key: number
  text_extracted: string
  text_corrected: string | null
  is_manual: boolean
  comment: string
  synthesis: string
  cross_note: string
  objective_id: string | null
  category_ids: string[]
  primary_category_id: string | null
  values: Record<string, FieldValue>
  created_at: string
}

export interface ProjectData {
  project: Project
  colors: Color[]
  categories: Category[]
  fields: FieldDef[]
  options: OptionItem[]
  sources: Source[]
  excerpts: Excerpt[]
}

export type TrashKind = 'project' | 'source' | 'excerpt' | 'category' | 'field' | 'option'

export interface TrashItem {
  kind: TrashKind
  id: string
  label: string
  detail: string
  deleted_at: string
}

export interface NewExcerptInput {
  source_id: string
  category_ids: string[]
  page_start: number | null
  printed_page: string | null
  text: string
  is_manual: boolean
}

export type ExcerptPatch = Partial<
  Pick<
    Excerpt,
    | 'comment'
    | 'synthesis'
    | 'cross_note'
    | 'objective_id'
    | 'text_corrected'
    | 'page_start'
    | 'page_end'
    | 'printed_page'
  >
>

export interface CategoryPatch {
  name?: string
  color_id?: string | null
  hidden?: boolean
  collapsed?: boolean
}

export interface FieldPatch {
  name?: string
  type?: FieldType
  hidden?: boolean
}

export interface DataInfo {
  dataDir: string
  dbFile: string
  autoBackupDir: string
  lastAutoBackup: string | null
}

export interface BackupResult {
  ok: boolean
  path?: string
  canceled?: boolean
}

/** Contrato da API exposta pelo processo principal. Todas as chamadas são assíncronas na interface. */
export interface ApiSpec {
  listProjects(): Project[]
  createProject(name: string, withSample: boolean): Project
  renameProject(id: string, name: string): void
  deleteProject(id: string): void
  getProjectData(projectId: string): ProjectData
  updateView(projectId: string, view: ViewSettings): void

  createSource(projectId: string): Source
  setSourceValue(sourceId: string, fieldId: string, value: FieldValue): void
  deleteSource(id: string): void
  countSourceExcerpts(id: string): number

  createExcerpt(input: NewExcerptInput): Excerpt
  updateExcerpt(id: string, patch: ExcerptPatch): void
  setExcerptCategories(id: string, categoryIds: string[]): void
  setExcerptValue(excerptId: string, fieldId: string, value: FieldValue): void
  deleteExcerpt(id: string): void

  createCategory(projectId: string, name: string, colorId: string | null): Category
  updateCategory(id: string, patch: CategoryPatch): void
  moveCategory(id: string, direction: -1 | 1): void
  countCategoryExcerpts(id: string): number
  deleteCategory(id: string, migrateTo: string | null): void

  createField(projectId: string, level: 'source' | 'excerpt', name: string, type: FieldType): FieldDef
  updateField(id: string, patch: FieldPatch): void
  moveField(id: string, direction: -1 | 1): void
  countFieldValues(id: string): number
  deleteField(id: string): void

  createOption(projectId: string, listKey: string, name: string): OptionItem
  renameOption(id: string, name: string): void
  moveOption(id: string, direction: -1 | 1): void
  countOptionUses(id: string): number
  deleteOption(id: string): void

  createColor(projectId: string, name: string, hex: string): Color
  updateColor(id: string, name: string, hex: string): void

  listTrash(projectId: string | null): TrashItem[]
  restore(kind: TrashKind, id: string): void
  purge(kind: TrashKind, id: string): void

  dataInfo(): DataInfo
  backupNow(): Promise<BackupResult>
  restoreBackup(): Promise<BackupResult>
}

export type ApiMethod = keyof ApiSpec

export const API_METHODS: ApiMethod[] = [
  'listProjects',
  'createProject',
  'renameProject',
  'deleteProject',
  'getProjectData',
  'updateView',
  'createSource',
  'setSourceValue',
  'deleteSource',
  'countSourceExcerpts',
  'createExcerpt',
  'updateExcerpt',
  'setExcerptCategories',
  'setExcerptValue',
  'deleteExcerpt',
  'createCategory',
  'updateCategory',
  'moveCategory',
  'countCategoryExcerpts',
  'deleteCategory',
  'createField',
  'updateField',
  'moveField',
  'countFieldValues',
  'deleteField',
  'createOption',
  'renameOption',
  'moveOption',
  'countOptionUses',
  'deleteOption',
  'createColor',
  'updateColor',
  'listTrash',
  'restore',
  'purge',
  'dataInfo',
  'backupNow',
  'restoreBackup'
]

/** Versão assíncrona usada pela interface. */
export type Api = {
  [K in ApiMethod]: (...args: Parameters<ApiSpec[K]>) => Promise<Awaited<ReturnType<ApiSpec[K]>>>
}
