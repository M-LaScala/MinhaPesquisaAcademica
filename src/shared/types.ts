import type { DoiLookup } from './crossref'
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
  | 'container_title'
  | 'container_authors'
  | 'extent'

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
  'source_type',
  'container_title',
  'container_authors',
  'extent'
]

export interface ViewSettings {
  /** Subcolunas de trecho ocultas em todas as categorias (ex.: 'synthesis'). */
  hiddenSubfields: string[]
  /** Larguras de coluna definidas pela usuária (chave = id da coluna). */
  colWidths: Record<string, number>
  /** Opacidade dos destaques no leitor (0,65 a 1). */
  highlightOpacity: number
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
  /** Chave interna (ex.: modelo de referência de um tipo de fonte). Independe do nome visível. */
  tkey: string | null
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

export type ValueOrigin = 'manual' | 'doi' | 'pdf'

export interface Source {
  id: string
  created_at: string
  values: Record<string, FieldValue>
  /** Origem dos valores importados (ausente = digitado pela usuária). */
  origins: Record<string, ValueOrigin>
  /** Referência escrita à mão (substitui a calculada). */
  ref_manual: string | null
  /** Referência calculada no momento em que a manual foi escrita (para avisar se os dados mudaram depois). */
  ref_manual_base: string | null
}

/** Palavra reconhecida por OCR, em coordenadas relativas à página (0 a 1). */
export interface OcrWord {
  t: string
  x: number
  y: number
  w: number
  h: number
}

export interface OcrLine {
  words: OcrWord[]
}

export interface OcrPage {
  page: number
  lines: OcrLine[]
}

export interface PageTextInput {
  page: number
  text: string
}

export interface PdfSearchHit {
  file_id: string
  source_id: string
  page: number
  /** Trecho do texto com o termo entre ⟦ e ⟧. */
  snippet: string
  origin: 'pdf' | 'ocr'
}

/** Retângulo de um destaque, em coordenadas relativas à página (0 a 1). */
export interface AnchorRect {
  p: number
  x: number
  y: number
  w: number
  h: number
}

/** Localização de um trecho no PDF: retângulos por página + o texto exato selecionado. */
export interface Anchor {
  rects: AnchorRect[]
  exact: string
  /** Seleção feita desenhando uma área (PDF sem texto selecionável). */
  area?: boolean
  /** Texto selecionado sobre o reconhecimento por OCR (pode ter erros de leitura). */
  ocr?: boolean
}

export interface SourceFile {
  id: string
  source_id: string
  original_name: string
  sha256: string
  size: number
  page_count: number | null
  has_text: boolean | null
  last_page: number | null
  created_at: string
  /** Páginas com texto guardado para a busca (extraído do PDF ou por OCR). */
  indexed_pages: number
  /** Páginas reconhecidas por OCR. */
  ocr_pages: number
}

export interface Highlight {
  id: string
  source_file_id: string
  /** Destaque vinculado a um trecho (vai para a tabela). Nulo = destaque comum, só visual. */
  excerpt_id: string | null
  /** Cor do destaque comum. O vinculado usa a cor da categoria do trecho. */
  color_id: string | null
  anchor: Anchor
  text: string
  created_at: string
}

export interface Excerpt {
  id: string
  source_id: string
  source_file_id: string | null
  anchor: Anchor | null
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

export interface DraftMeta {
  id: string
  name: string
  position: number
  updated_at: string
}

export interface Draft extends DraftMeta {
  /** Documento do editor (JSON do ProseMirror/TipTap). */
  content: unknown
}

export interface DraftVersion {
  id: string
  reason: 'auto' | 'antes-de-restaurar' | 'manual'
  created_at: string
  /** Prévia do texto (começo do documento). */
  preview: string
}

export interface ProjectData {
  project: Project
  colors: Color[]
  categories: Category[]
  fields: FieldDef[]
  options: OptionItem[]
  sources: Source[]
  excerpts: Excerpt[]
  files: SourceFile[]
  highlights: Highlight[]
  drafts: DraftMeta[]
}

export type TrashKind = 'project' | 'source' | 'excerpt' | 'category' | 'field' | 'option' | 'highlight' | 'draft'

export interface TrashItem {
  kind: TrashKind
  id: string
  label: string
  detail: string
  deleted_at: string
}

export interface NewExcerptInput {
  source_id: string
  /** Quando o trecho vem do leitor: arquivo e localização (cria também a marcação no PDF). */
  source_file_id?: string | null
  anchor?: Anchor | null
  page_end?: number | null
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

export interface PickedPdf {
  path: string
  name: string
  size: number
  sha256: string
  /** Fontes do projeto que já têm este mesmo arquivo. */
  duplicates: { source_id: string; title: string }[]
}

export interface BackupResult {
  ok: boolean
  path?: string
  canceled?: boolean
}

export interface SheetCell {
  v: string
  /** Texto com partes em negrito (ex.: referência ABNT). */
  rich?: { t: string; b?: boolean }[]
  fill?: string
  color?: string
  bold?: boolean
  center?: boolean
  wrap?: boolean
  /** Última linha de um bloco de fonte: borda inferior mais forte. */
  blockEnd?: boolean
}

export interface SheetSpec {
  name: string
  /** Largura das colunas, em caracteres. */
  widths: number[]
  header: (SheetCell | null)[][]
  body: (SheetCell | null)[][]
  /** Células mescladas, em linhas/colunas absolutas a partir de 1 (cabeçalho incluído). */
  merges: { r1: number; c1: number; r2: number; c2: number }[]
  freeze?: { rows: number; cols: number }
}

export interface ExportFile {
  kind: 'xlsx' | 'csv'
  defaultName: string
  sheets?: SheetSpec[]
  text?: string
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
  applyImported(sourceId: string, entries: { fieldId: string; value: FieldValue }[], origin: ValueOrigin): void
  deleteSource(id: string): void
  countSourceExcerpts(id: string): number

  createExcerpt(input: NewExcerptInput): Excerpt
  updateExcerpt(id: string, patch: ExcerptPatch): void
  setExcerptCategories(id: string, categoryIds: string[]): void
  setExcerptValue(excerptId: string, fieldId: string, value: FieldValue): void
  deleteExcerpt(id: string): void

  pickPdf(projectId: string): Promise<PickedPdf | null>
  attachPdf(sourceId: string, path: string, originalName: string): SourceFile
  createSourceFromPdf(projectId: string, path: string, originalName: string): { source: Source; file: SourceFile }
  readPdf(fileId: string): Uint8Array
  setFileInfo(fileId: string, pageCount: number, hasText: boolean): void
  setLastPage(fileId: string, page: number): void
  createHighlight(fileId: string, colorId: string, anchor: Anchor): Highlight
  updateHighlightColor(id: string, colorId: string): void
  linkHighlight(id: string, categoryIds: string[]): Excerpt
  /** Remove só a marcação visual; o trecho (se houver) continua na tabela. */
  deleteHighlight(id: string): void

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
  setOptionKey(id: string, tkey: string | null): void

  createColor(projectId: string, name: string, hex: string): Color
  updateColor(id: string, name: string, hex: string): void

  listTrash(projectId: string | null): TrashItem[]
  restore(kind: TrashKind, id: string): void
  purge(kind: TrashKind, id: string): void

  createDraft(projectId: string, name: string): DraftMeta
  getDraft(id: string): Draft
  renameDraft(id: string, name: string): void
  moveDraft(id: string, direction: -1 | 1): void
  /** Salva o conteúdo; guarda uma versão automática a cada 10 minutos de edição. */
  saveDraft(id: string, content: unknown): void
  deleteDraft(id: string): void
  listDraftVersions(id: string): DraftVersion[]
  /** Restaura uma versão (o conteúdo atual vira uma versão antes, para poder voltar). */
  restoreDraftVersion(versionId: string): Draft
  exportDraftDocx(name: string, content: unknown): Promise<BackupResult>
  exportDraftPdf(name: string, html: string): Promise<BackupResult>

  setManualReference(sourceId: string, text: string | null, base: string | null): void
  /** Guarda o texto extraído das páginas de um PDF (para a busca no texto integral). */
  savePageTexts(fileId: string, pages: PageTextInput[]): void
  getOcrPages(fileId: string): OcrPage[]
  /** Busca no texto integral dos PDFs do projeto (ou de um só arquivo). */
  searchPdfText(projectId: string, query: string, fileId?: string): PdfSearchHit[]
  /** Reconhece o texto de uma página (imagem PNG) e guarda o resultado. */
  ocrPage(fileId: string, page: number, png: Uint8Array): Promise<OcrPage>

  lookupDoi(doi: string): Promise<DoiLookup>
  saveExport(file: ExportFile): Promise<BackupResult>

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
  'applyImported',
  'deleteSource',
  'countSourceExcerpts',
  'createExcerpt',
  'updateExcerpt',
  'setExcerptCategories',
  'setExcerptValue',
  'deleteExcerpt',
  'pickPdf',
  'attachPdf',
  'createSourceFromPdf',
  'readPdf',
  'setFileInfo',
  'setLastPage',
  'createHighlight',
  'updateHighlightColor',
  'linkHighlight',
  'deleteHighlight',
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
  'setOptionKey',
  'createColor',
  'updateColor',
  'listTrash',
  'restore',
  'purge',
  'createDraft',
  'getDraft',
  'renameDraft',
  'moveDraft',
  'saveDraft',
  'deleteDraft',
  'listDraftVersions',
  'restoreDraftVersion',
  'exportDraftDocx',
  'exportDraftPdf',
  'setManualReference',
  'savePageTexts',
  'getOcrPages',
  'searchPdfText',
  'ocrPage',
  'lookupDoi',
  'saveExport',
  'dataInfo',
  'backupNow',
  'restoreBackup'
]

/** Versão assíncrona usada pela interface. */
export type Api = {
  [K in ApiMethod]: (...args: Parameters<ApiSpec[K]>) => Promise<Awaited<ReturnType<ApiSpec[K]>>>
}
