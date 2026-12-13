// Regras de dados. Princípios: IDs estáveis, exclusão lógica (lixeira), nada é apagado sem aviso.
import { randomUUID } from 'node:crypto'
import { all, get, run, tx } from './db'
import {
  DEFAULT_CATEGORIES,
  DEFAULT_OBJECTIVES,
  DEFAULT_PALETTE,
  DEFAULT_SOURCE_FIELDS
} from './template'
import type {
  Anchor,
  ApiSpec,
  Highlight,
  SourceFile,
  Category,
  CategoryPatch,
  Color,
  Excerpt,
  ExcerptPatch,
  FieldDef,
  FieldPatch,
  FieldType,
  FieldValue,
  NewExcerptInput,
  OptionItem,
  Project,
  ProjectData,
  Source,
  TrashItem,
  TrashKind,
  ValueOrigin,
  Draft,
  DraftMeta,
  DraftVersion,
  OcrLine,
  OcrPage,
  PageTextInput,
  PdfSearchHit,
  ViewSettings
} from '@shared/types'

const now = (): string => new Date().toISOString()
const uid = (): string => randomUUID()

const DEFAULT_VIEW: ViewSettings = { hiddenSubfields: [], colWidths: {}, highlightOpacity: 0.8 }

interface ProjectRow {
  id: string
  name: string
  view_json: string
  created_at: string
  updated_at: string
}

function toProject(r: ProjectRow): Project {
  let view = DEFAULT_VIEW
  try {
    view = { ...DEFAULT_VIEW, ...JSON.parse(r.view_json) }
  } catch {
    /* mantém padrão */
  }
  return { id: r.id, name: r.name, created_at: r.created_at, updated_at: r.updated_at, view }
}

function touchProject(projectId: string): void {
  run('UPDATE projects SET updated_at = ? WHERE id = ?', now(), projectId)
}

function projectOfSource(sourceId: string): string {
  const r = get<{ project_id: string }>('SELECT project_id FROM sources WHERE id = ?', sourceId)
  if (!r) throw new Error('Fonte não encontrada')
  return r.project_id
}

function projectOfExcerpt(excerptId: string): string {
  const r = get<{ project_id: string }>(
    'SELECT s.project_id FROM excerpts e JOIN sources s ON s.id = e.source_id WHERE e.id = ?',
    excerptId
  )
  if (!r) throw new Error('Trecho não encontrado')
  return r.project_id
}

function nextPosition(table: string, where: string, ...params: string[]): number {
  const r = get<{ p: number | null }>(`SELECT MAX(position) AS p FROM ${table} WHERE ${where}`, ...params)
  return (r?.p ?? -1) + 1
}

/** Troca a posição de um item com o vizinho visível (mesmo grupo). */
function swapPosition(table: string, id: string, direction: -1 | 1, groupWhere: string, groupParams: string[]): void {
  tx(() => {
    const items = all<{ id: string; position: number }>(
      `SELECT id, position FROM ${table} WHERE ${groupWhere} AND deleted_at IS NULL ORDER BY position`,
      ...groupParams
    )
    const i = items.findIndex((x) => x.id === id)
    const j = i + direction
    if (i < 0 || j < 0 || j >= items.length) return
    // Renumera tudo para evitar posições repetidas.
    const ordered = items.map((x) => x.id)
    ;[ordered[i], ordered[j]] = [ordered[j], ordered[i]]
    ordered.forEach((itemId, idx) => run(`UPDATE ${table} SET position = ? WHERE id = ?`, idx, itemId))
  })
}

// ---------------------------------------------------------------- Projetos

function seedProjectConfig(projectId: string): void {
  const colorIds = new Map<string, string>()
  DEFAULT_PALETTE.forEach((c, i) => {
    const id = uid()
    colorIds.set(c.name, id)
    run('INSERT INTO colors (id, project_id, name, hex, position) VALUES (?, ?, ?, ?, ?)', id, projectId, c.name, c.hex, i)
  })
  DEFAULT_CATEGORIES.forEach((c, i) => {
    run(
      'INSERT INTO categories (id, project_id, name, color_id, position) VALUES (?, ?, ?, ?, ?)',
      uid(),
      projectId,
      c.name,
      colorIds.get(c.color) ?? null,
      i
    )
  })
  DEFAULT_SOURCE_FIELDS.forEach((f, i) => {
    const fieldId = uid()
    run(
      'INSERT INTO field_defs (id, project_id, level, name, type, role, position, hidden) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      fieldId,
      projectId,
      'source',
      f.name,
      f.type,
      f.role ?? null,
      i,
      f.hidden ?? false
    )
    f.options?.forEach((opt, j) => {
      const o = typeof opt === 'string' ? { name: opt, tkey: null } : opt
      run(
        'INSERT INTO options (id, project_id, list_key, name, position, tkey) VALUES (?, ?, ?, ?, ?, ?)',
        uid(),
        projectId,
        fieldId,
        o.name,
        j,
        o.tkey
      )
    })
  })
  DEFAULT_OBJECTIVES.forEach((name, i) => {
    run(
      'INSERT INTO options (id, project_id, list_key, name, position) VALUES (?, ?, ?, ?, ?)',
      uid(),
      projectId,
      'objectives',
      name,
      i
    )
  })
}

type RepoApi = Omit<
  ApiSpec,
  | 'dataInfo'
  | 'backupNow'
  | 'restoreBackup'
  | 'pickPdf'
  | 'attachPdf'
  | 'createSourceFromPdf'
  | 'readPdf'
  | 'lookupDoi'
  | 'saveExport'
  | 'exportDraftDocx'
  | 'exportDraftPdf'
  | 'ocrPage'
>

export const repo: RepoApi = {
  listProjects(): Project[] {
    return all<ProjectRow>('SELECT * FROM projects WHERE deleted_at IS NULL ORDER BY updated_at DESC').map(toProject)
  },

  createProject(name: string, withSample: boolean): Project {
    return tx(() => {
      const id = uid()
      const t = now()
      run(
        'INSERT INTO projects (id, name, view_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        id,
        name.trim() || 'Novo projeto',
        JSON.stringify(DEFAULT_VIEW),
        t,
        t
      )
      seedProjectConfig(id)
      if (withSample) loadSampleData(id)
      return toProject(get<ProjectRow>('SELECT * FROM projects WHERE id = ?', id)!)
    })
  },

  renameProject(id: string, name: string): void {
    run('UPDATE projects SET name = ?, updated_at = ? WHERE id = ?', name.trim() || 'Sem nome', now(), id)
  },

  deleteProject(id: string): void {
    run('UPDATE projects SET deleted_at = ? WHERE id = ?', now(), id)
  },

  getProjectData(projectId: string): ProjectData {
    const p = get<ProjectRow>('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL', projectId)
    if (!p) throw new Error('Projeto não encontrado')

    const colors = all<Color>('SELECT id, name, hex, position FROM colors WHERE project_id = ? ORDER BY position', projectId)
    const categories = all<Omit<Category, 'hidden' | 'collapsed'> & { hidden: number; collapsed: number }>(
      'SELECT id, name, color_id, position, hidden, collapsed FROM categories WHERE project_id = ? AND deleted_at IS NULL ORDER BY position',
      projectId
    ).map((c) => ({ ...c, hidden: !!c.hidden, collapsed: !!c.collapsed }))
    const fields = all<Omit<FieldDef, 'hidden'> & { hidden: number }>(
      'SELECT id, level, name, type, role, position, hidden FROM field_defs WHERE project_id = ? AND deleted_at IS NULL ORDER BY level, position',
      projectId
    ).map((f) => ({ ...f, hidden: !!f.hidden }))
    const options = all<OptionItem>(
      'SELECT id, list_key, name, position, tkey FROM options WHERE project_id = ? AND deleted_at IS NULL ORDER BY list_key, position',
      projectId
    )

    const sourceRows = all<{ id: string; created_at: string; ref_manual: string | null; ref_manual_base: string | null }>(
      'SELECT id, created_at, ref_manual, ref_manual_base FROM sources WHERE project_id = ? AND deleted_at IS NULL ORDER BY created_at',
      projectId
    )
    const sourceMap = new Map<string, Source>()
    for (const s of sourceRows) sourceMap.set(s.id, { ...s, values: {}, origins: {} })
    for (const v of all<{ source_id: string; field_id: string; value_json: string; origin: string }>(
      `SELECT sv.source_id, sv.field_id, sv.value_json, sv.origin FROM source_values sv
       JOIN sources s ON s.id = sv.source_id WHERE s.project_id = ? AND s.deleted_at IS NULL`,
      projectId
    )) {
      const src = sourceMap.get(v.source_id)
      if (src) {
        src.values[v.field_id] = JSON.parse(v.value_json) as FieldValue
        if (v.origin !== 'manual') src.origins[v.field_id] = v.origin as ValueOrigin
      }
    }

    type ExRow = Omit<Excerpt, 'is_manual' | 'category_ids' | 'primary_category_id' | 'values' | 'anchor'> & {
      is_manual: number
      anchor_json: string | null
    }
    const exRows = all<ExRow>(
      `SELECT e.id, e.source_id, e.source_file_id, e.anchor_json, e.page_start, e.page_end, e.printed_page, e.sort_key, e.text_extracted,
              e.text_corrected, e.is_manual, e.comment, e.synthesis, e.cross_note, e.objective_id, e.created_at
       FROM excerpts e JOIN sources s ON s.id = e.source_id
       WHERE s.project_id = ? AND s.deleted_at IS NULL AND e.deleted_at IS NULL
       ORDER BY e.sort_key, e.created_at`,
      projectId
    )
    const exMap = new Map<string, Excerpt>()
    for (const { anchor_json, ...e } of exRows) {
      exMap.set(e.id, {
        ...e,
        anchor: anchor_json ? (JSON.parse(anchor_json) as Anchor) : null,
        is_manual: !!e.is_manual,
        category_ids: [],
        primary_category_id: null,
        values: {}
      })
    }
    for (const ec of all<{ excerpt_id: string; category_id: string; is_primary: number }>(
      `SELECT ec.excerpt_id, ec.category_id, ec.is_primary FROM excerpt_categories ec
       JOIN categories c ON c.id = ec.category_id
       WHERE c.project_id = ? AND c.deleted_at IS NULL ORDER BY ec.is_primary DESC`,
      projectId
    )) {
      const ex = exMap.get(ec.excerpt_id)
      if (!ex) continue
      ex.category_ids.push(ec.category_id)
      if (ec.is_primary) ex.primary_category_id = ec.category_id
    }
    for (const v of all<{ excerpt_id: string; field_id: string; value_json: string }>(
      `SELECT ev.excerpt_id, ev.field_id, ev.value_json FROM excerpt_values ev
       JOIN excerpts e ON e.id = ev.excerpt_id JOIN sources s ON s.id = e.source_id
       WHERE s.project_id = ?`,
      projectId
    )) {
      const ex = exMap.get(v.excerpt_id)
      if (ex) ex.values[v.field_id] = JSON.parse(v.value_json) as FieldValue
    }

    const files = all<Omit<SourceFile, 'has_text'> & { has_text: number | null }>(
      `SELECT f.id, f.source_id, f.original_name, f.sha256, f.size, f.page_count, f.has_text, f.last_page, f.created_at,
              (SELECT COUNT(*) FROM page_texts pt WHERE pt.file_id = f.id) AS indexed_pages,
              (SELECT COUNT(*) FROM page_texts pt WHERE pt.file_id = f.id AND pt.origin = 'ocr') AS ocr_pages
       FROM source_files f JOIN sources s ON s.id = f.source_id
       WHERE s.project_id = ? AND s.deleted_at IS NULL AND f.deleted_at IS NULL ORDER BY f.created_at`,
      projectId
    ).map((f) => ({ ...f, has_text: f.has_text == null ? null : !!f.has_text }))

    // Destaques ativos: os vinculados só aparecem se o trecho também estiver ativo.
    const highlights = all<Omit<Highlight, 'anchor'> & { anchor_json: string }>(
      `SELECT h.id, h.source_file_id, h.excerpt_id, h.color_id, h.anchor_json, h.text, h.created_at
       FROM highlights h JOIN source_files f ON f.id = h.source_file_id JOIN sources s ON s.id = f.source_id
       LEFT JOIN excerpts e ON e.id = h.excerpt_id
       WHERE s.project_id = ? AND h.deleted_at IS NULL AND f.deleted_at IS NULL
         AND (h.excerpt_id IS NULL OR e.deleted_at IS NULL)`,
      projectId
    ).map(({ anchor_json, ...h }) => ({ ...h, anchor: JSON.parse(anchor_json) as Anchor }))

    const drafts = all<DraftMeta>(
      'SELECT id, name, position, updated_at FROM drafts WHERE project_id = ? AND deleted_at IS NULL ORDER BY position',
      projectId
    )

    return {
      drafts,
      project: toProject(p),
      colors,
      categories,
      fields,
      options,
      sources: [...sourceMap.values()],
      excerpts: [...exMap.values()],
      files,
      highlights
    }
  },

  updateView(projectId: string, view: ViewSettings): void {
    run('UPDATE projects SET view_json = ? WHERE id = ?', JSON.stringify(view), projectId)
  },

  // -------------------------------------------------------------- Fontes

  createSource(projectId: string): Source {
    const id = uid()
    const t = now()
    run('INSERT INTO sources (id, project_id, created_at, updated_at) VALUES (?, ?, ?, ?)', id, projectId, t, t)
    touchProject(projectId)
    return { id, created_at: t, values: {}, origins: {}, ref_manual: null, ref_manual_base: null }
  },

  setSourceValue(sourceId: string, fieldId: string, value: FieldValue): void {
    tx(() => {
      const t = now()
      if (value === null || value === '' || (Array.isArray(value) && value.length === 0)) {
        run('DELETE FROM source_values WHERE source_id = ? AND field_id = ?', sourceId, fieldId)
      } else {
        run(
          `INSERT INTO source_values (source_id, field_id, value_json, origin, updated_at) VALUES (?, ?, ?, 'manual', ?)
           ON CONFLICT(source_id, field_id) DO UPDATE SET value_json = excluded.value_json, origin = 'manual', updated_at = excluded.updated_at`,
          sourceId,
          fieldId,
          JSON.stringify(value),
          t
        )
      }
      run('UPDATE sources SET updated_at = ? WHERE id = ?', t, sourceId)
      touchProject(projectOfSource(sourceId))
    })
  },

  /** Grava dados importados (DOI, metadados do PDF), marcados como importados. A escolha do que gravar é da usuária. */
  applyImported(sourceId: string, entries: { fieldId: string; value: FieldValue }[], origin: ValueOrigin): void {
    tx(() => {
      const t = now()
      for (const e of entries) {
        if (e.value === null || e.value === '') continue
        run(
          `INSERT INTO source_values (source_id, field_id, value_json, origin, updated_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(source_id, field_id) DO UPDATE SET value_json = excluded.value_json, origin = excluded.origin, updated_at = excluded.updated_at`,
          sourceId,
          e.fieldId,
          JSON.stringify(e.value),
          origin,
          t
        )
      }
      run('UPDATE sources SET updated_at = ? WHERE id = ?', t, sourceId)
      touchProject(projectOfSource(sourceId))
    })
  },

  deleteSource(id: string): void {
    run('UPDATE sources SET deleted_at = ? WHERE id = ?', now(), id)
  },

  countSourceExcerpts(id: string): number {
    return get<{ n: number }>('SELECT COUNT(*) AS n FROM excerpts WHERE source_id = ? AND deleted_at IS NULL', id)?.n ?? 0
  },

  // -------------------------------------------------------------- Trechos

  createExcerpt(input: NewExcerptInput): Excerpt {
    return tx(() => {
      const id = uid()
      const t = now()
      const anchor = input.anchor ?? null
      const sortKey = anchor ? anchorSortKey(anchor) : manualSortKey(input.source_id, input.page_start ?? 0)
      const pageEnd = input.page_end ?? input.page_start
      run(
        `INSERT INTO excerpts (id, source_id, source_file_id, anchor_json, page_start, page_end, printed_page, sort_key,
                               text_extracted, is_manual, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        input.source_id,
        input.source_file_id ?? null,
        anchor ? JSON.stringify(anchor) : null,
        input.page_start,
        pageEnd,
        input.printed_page,
        sortKey,
        input.text,
        input.is_manual,
        t,
        t
      )
      if (anchor && input.source_file_id) {
        run(
          'INSERT INTO highlights (id, source_file_id, excerpt_id, anchor_json, text, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          uid(),
          input.source_file_id,
          id,
          JSON.stringify(anchor),
          input.text,
          t
        )
      }
      input.category_ids.forEach((cid, i) => {
        run('INSERT INTO excerpt_categories (excerpt_id, category_id, is_primary) VALUES (?, ?, ?)', id, cid, i === 0)
      })
      touchProject(projectOfSource(input.source_id))
      return {
        id,
        source_id: input.source_id,
        source_file_id: input.source_file_id ?? null,
        anchor,
        page_start: input.page_start,
        page_end: pageEnd ?? null,
        printed_page: input.printed_page,
        sort_key: sortKey,
        text_extracted: input.text,
        text_corrected: null,
        is_manual: input.is_manual,
        comment: '',
        synthesis: '',
        cross_note: '',
        objective_id: null,
        category_ids: [...input.category_ids],
        primary_category_id: input.category_ids[0] ?? null,
        values: {},
        created_at: t
      }
    })
  },

  updateExcerpt(id: string, patch: ExcerptPatch): void {
    const allowed: (keyof ExcerptPatch)[] = [
      'comment',
      'synthesis',
      'cross_note',
      'objective_id',
      'text_corrected',
      'page_start',
      'page_end',
      'printed_page'
    ]
    const keys = (Object.keys(patch) as (keyof ExcerptPatch)[]).filter((k) => allowed.includes(k))
    if (keys.length === 0) return
    tx(() => {
      const sets = keys.map((k) => `${k} = ?`).join(', ')
      run(`UPDATE excerpts SET ${sets}, updated_at = ? WHERE id = ?`, ...keys.map((k) => patch[k] ?? null), now(), id)
      touchProject(projectOfExcerpt(id))
    })
  },

  setExcerptCategories(id: string, categoryIds: string[]): void {
    if (categoryIds.length === 0) throw new Error('O trecho precisa de pelo menos uma categoria')
    tx(() => {
      run('DELETE FROM excerpt_categories WHERE excerpt_id = ?', id)
      categoryIds.forEach((cid, i) =>
        run('INSERT INTO excerpt_categories (excerpt_id, category_id, is_primary) VALUES (?, ?, ?)', id, cid, i === 0)
      )
      run('UPDATE excerpts SET updated_at = ? WHERE id = ?', now(), id)
      touchProject(projectOfExcerpt(id))
    })
  },

  setExcerptValue(excerptId: string, fieldId: string, value: FieldValue): void {
    tx(() => {
      if (value === null || value === '') {
        run('DELETE FROM excerpt_values WHERE excerpt_id = ? AND field_id = ?', excerptId, fieldId)
      } else {
        run(
          `INSERT INTO excerpt_values (excerpt_id, field_id, value_json, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT(excerpt_id, field_id) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
          excerptId,
          fieldId,
          JSON.stringify(value),
          now()
        )
      }
      touchProject(projectOfExcerpt(excerptId))
    })
  },

  /** Trecho vai para a lixeira junto com suas marcações no PDF (voltam juntos ao restaurar). */
  deleteExcerpt(id: string): void {
    tx(() => {
      const t = now()
      run('UPDATE excerpts SET deleted_at = ? WHERE id = ?', t, id)
      run('UPDATE highlights SET deleted_at = ? WHERE excerpt_id = ? AND deleted_at IS NULL', t, id)
    })
  },

  // -------------------------------------------------------------- PDF: leitura e destaques

  setFileInfo(fileId: string, pageCount: number, hasText: boolean): void {
    run('UPDATE source_files SET page_count = ?, has_text = ? WHERE id = ?', pageCount, hasText, fileId)
  },

  setLastPage(fileId: string, page: number): void {
    run('UPDATE source_files SET last_page = ? WHERE id = ?', page, fileId)
  },

  createHighlight(fileId: string, colorId: string, anchor: Anchor): Highlight {
    const id = uid()
    const t = now()
    run(
      'INSERT INTO highlights (id, source_file_id, color_id, anchor_json, text, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      fileId,
      colorId,
      JSON.stringify(anchor),
      anchor.exact,
      t
    )
    return { id, source_file_id: fileId, excerpt_id: null, color_id: colorId, anchor, text: anchor.exact, created_at: t }
  },

  updateHighlightColor(id: string, colorId: string): void {
    run('UPDATE highlights SET color_id = ? WHERE id = ?', colorId, id)
  },

  /** Transforma um destaque comum em trecho da tabela. */
  linkHighlight(id: string, categoryIds: string[]): Excerpt {
    if (categoryIds.length === 0) throw new Error('Escolha pelo menos uma categoria')
    return tx(() => {
      const h = get<{ source_file_id: string; anchor_json: string; text: string; excerpt_id: string | null }>(
        'SELECT source_file_id, anchor_json, text, excerpt_id FROM highlights WHERE id = ?',
        id
      )
      if (!h) throw new Error('Destaque não encontrado')
      if (h.excerpt_id) throw new Error('Este destaque já é um trecho da tabela')
      const f = get<{ source_id: string }>('SELECT source_id FROM source_files WHERE id = ?', h.source_file_id)!
      const anchor = JSON.parse(h.anchor_json) as Anchor
      const pages = anchor.rects.map((r) => r.p)
      const ex = repo.createExcerpt({
        source_id: f.source_id,
        category_ids: categoryIds,
        page_start: Math.min(...pages),
        page_end: Math.max(...pages),
        printed_page: null,
        text: h.text,
        is_manual: !!anchor.area,
        source_file_id: null,
        anchor
      })
      run('UPDATE excerpts SET source_file_id = ? WHERE id = ?', h.source_file_id, ex.id)
      run('UPDATE highlights SET excerpt_id = ?, color_id = NULL WHERE id = ?', ex.id, id)
      return { ...ex, source_file_id: h.source_file_id }
    })
  },

  deleteHighlight(id: string): void {
    run('UPDATE highlights SET deleted_at = ? WHERE id = ?', now(), id)
  },

  // -------------------------------------------------------------- Categorias

  createCategory(projectId: string, name: string, colorId: string | null): Category {
    const id = uid()
    const position = nextPosition('categories', 'project_id = ?', projectId)
    run(
      'INSERT INTO categories (id, project_id, name, color_id, position) VALUES (?, ?, ?, ?, ?)',
      id,
      projectId,
      name.trim() || 'Nova categoria',
      colorId,
      position
    )
    return { id, name, color_id: colorId, position, hidden: false, collapsed: false }
  },

  updateCategory(id: string, patch: CategoryPatch): void {
    const keys = (Object.keys(patch) as (keyof CategoryPatch)[]).filter((k) =>
      ['name', 'color_id', 'hidden', 'collapsed'].includes(k)
    )
    if (keys.length === 0) return
    run(`UPDATE categories SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => patch[k]), id)
  },

  moveCategory(id: string, direction: -1 | 1): void {
    const r = get<{ project_id: string }>('SELECT project_id FROM categories WHERE id = ?', id)
    if (r) swapPosition('categories', id, direction, 'project_id = ?', [r.project_id])
  },

  countCategoryExcerpts(id: string): number {
    return (
      get<{ n: number }>(
        `SELECT COUNT(*) AS n FROM excerpt_categories ec JOIN excerpts e ON e.id = ec.excerpt_id
         WHERE ec.category_id = ? AND e.deleted_at IS NULL`,
        id
      )?.n ?? 0
    )
  },

  /** Exclui (para a lixeira). Com `migrateTo`, os trechos passam para a outra categoria antes. */
  deleteCategory(id: string, migrateTo: string | null): void {
    tx(() => {
      if (migrateTo) {
        const links = all<{ excerpt_id: string; is_primary: number }>(
          'SELECT excerpt_id, is_primary FROM excerpt_categories WHERE category_id = ?',
          id
        )
        for (const l of links) {
          const already = get('SELECT 1 FROM excerpt_categories WHERE excerpt_id = ? AND category_id = ?', l.excerpt_id, migrateTo)
          if (already) {
            if (l.is_primary)
              run('UPDATE excerpt_categories SET is_primary = 1 WHERE excerpt_id = ? AND category_id = ?', l.excerpt_id, migrateTo)
          } else {
            run(
              'INSERT INTO excerpt_categories (excerpt_id, category_id, is_primary) VALUES (?, ?, ?)',
              l.excerpt_id,
              migrateTo,
              l.is_primary
            )
          }
        }
        run('DELETE FROM excerpt_categories WHERE category_id = ?', id)
      }
      run('UPDATE categories SET deleted_at = ? WHERE id = ?', now(), id)
    })
  },

  // -------------------------------------------------------------- Campos

  createField(projectId: string, level: 'source' | 'excerpt', name: string, type: FieldType): FieldDef {
    const id = uid()
    const position = nextPosition('field_defs', 'project_id = ? AND level = ?', projectId, level)
    run(
      'INSERT INTO field_defs (id, project_id, level, name, type, position) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      projectId,
      level,
      name.trim() || 'Novo campo',
      type,
      position
    )
    return { id, level, name, type, role: null, position, hidden: false }
  },

  updateField(id: string, patch: FieldPatch): void {
    const keys = (Object.keys(patch) as (keyof FieldPatch)[]).filter((k) => ['name', 'type', 'hidden'].includes(k))
    if (keys.length === 0) return
    run(`UPDATE field_defs SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => patch[k]), id)
  },

  moveField(id: string, direction: -1 | 1): void {
    const r = get<{ project_id: string; level: string }>('SELECT project_id, level FROM field_defs WHERE id = ?', id)
    if (r) swapPosition('field_defs', id, direction, 'project_id = ? AND level = ?', [r.project_id, r.level])
  },

  countFieldValues(id: string): number {
    const a = get<{ n: number }>('SELECT COUNT(*) AS n FROM source_values WHERE field_id = ?', id)?.n ?? 0
    const b = get<{ n: number }>('SELECT COUNT(*) AS n FROM excerpt_values WHERE field_id = ?', id)?.n ?? 0
    return a + b
  },

  deleteField(id: string): void {
    run('UPDATE field_defs SET deleted_at = ? WHERE id = ?', now(), id)
  },

  // -------------------------------------------------------------- Opções de menus

  createOption(projectId: string, listKey: string, name: string): OptionItem {
    const id = uid()
    const position = nextPosition('options', 'project_id = ? AND list_key = ?', projectId, listKey)
    run(
      'INSERT INTO options (id, project_id, list_key, name, position) VALUES (?, ?, ?, ?, ?)',
      id,
      projectId,
      listKey,
      name.trim() || 'Nova opção',
      position
    )
    return { id, list_key: listKey, name, position, tkey: null }
  },

  setOptionKey(id: string, tkey: string | null): void {
    run('UPDATE options SET tkey = ? WHERE id = ?', tkey, id)
  },

  renameOption(id: string, name: string): void {
    run('UPDATE options SET name = ? WHERE id = ?', name.trim() || 'Sem nome', id)
  },

  moveOption(id: string, direction: -1 | 1): void {
    const r = get<{ project_id: string; list_key: string }>('SELECT project_id, list_key FROM options WHERE id = ?', id)
    if (r) swapPosition('options', id, direction, 'project_id = ? AND list_key = ?', [r.project_id, r.list_key])
  },

  countOptionUses(id: string): number {
    const asValue = get<{ n: number }>('SELECT COUNT(*) AS n FROM source_values WHERE value_json = ?', JSON.stringify(id))?.n ?? 0
    const asObjective =
      get<{ n: number }>('SELECT COUNT(*) AS n FROM excerpts WHERE objective_id = ? AND deleted_at IS NULL', id)?.n ?? 0
    return asValue + asObjective
  },

  /** A opção vai para a lixeira; os registros continuam apontando para ela e voltam a exibi-la se for restaurada. */
  deleteOption(id: string): void {
    run('UPDATE options SET deleted_at = ? WHERE id = ?', now(), id)
  },

  // -------------------------------------------------------------- Referência manual

  setManualReference(sourceId: string, text: string | null, base: string | null): void {
    const clean = text?.trim() || null
    run('UPDATE sources SET ref_manual = ?, ref_manual_base = ? WHERE id = ?', clean, clean ? base : null, sourceId)
    const r = get<{ project_id: string }>('SELECT project_id FROM sources WHERE id = ?', sourceId)
    if (r) touchProject(r.project_id)
  },

  // -------------------------------------------------------------- Texto das páginas (busca e OCR)

  savePageTexts(fileId: string, pages: PageTextInput[]): void {
    tx(() => {
      for (const p of pages) {
        // Página já reconhecida por OCR não é sobrescrita pelo texto (vazio) do PDF.
        const cur = get<{ origin: string }>('SELECT origin FROM page_texts WHERE file_id = ? AND page = ?', fileId, p.page)
        if (cur?.origin === 'ocr') continue
        putPageText(fileId, p.page, 'pdf', p.text, null)
      }
    })
  },

  getOcrPages(fileId: string): OcrPage[] {
    return all<{ page: number; ocr_json: string }>(
      "SELECT page, ocr_json FROM page_texts WHERE file_id = ? AND origin = 'ocr' AND ocr_json IS NOT NULL ORDER BY page",
      fileId
    ).map((r) => ({ page: r.page, lines: JSON.parse(r.ocr_json) as OcrLine[] }))
  },

  searchPdfText(projectId: string, query: string, fileId?: string): PdfSearchHit[] {
    const terms = query
      .normalize('NFC')
      .split(/\s+/)
      .map((t) => t.replace(/["*^():]/g, '').trim())
      .filter(Boolean)
    if (!terms.length) return []
    // Cada palavra vira um termo exato (com prefixo na última, para buscar enquanto digita).
    const match = terms.map((t, i) => `"${t}"${i === terms.length - 1 ? '*' : ''}`).join(' ')
    return all<{ file_id: string; source_id: string; page: number; snippet: string; origin: 'pdf' | 'ocr' }>(
      `SELECT fts.file_id, f.source_id, fts.page, snippet(page_texts_fts, 0, '⟦', '⟧', '…', 14) AS snippet, pt.origin
       FROM page_texts_fts fts
       JOIN source_files f ON f.id = fts.file_id
       JOIN sources s ON s.id = f.source_id
       JOIN page_texts pt ON pt.file_id = fts.file_id AND pt.page = fts.page
       WHERE page_texts_fts MATCH ? AND s.project_id = ? AND s.deleted_at IS NULL AND f.deleted_at IS NULL
         AND (? IS NULL OR fts.file_id = ?)
       ORDER BY s.created_at, f.created_at, fts.page
       LIMIT 500`,
      match,
      projectId,
      fileId ?? null,
      fileId ?? null
    ).map((r) => ({ ...r, page: Number(r.page) }))
  },

  // -------------------------------------------------------------- Rascunhos

  createDraft(projectId: string, name: string): DraftMeta {
    const id = uid()
    const t = now()
    const position = nextPosition('drafts', 'project_id = ?', projectId)
    const clean = name.trim() || 'Novo rascunho'
    run(
      'INSERT INTO drafts (id, project_id, name, content_json, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      projectId,
      clean,
      JSON.stringify(EMPTY_DOC),
      position,
      t,
      t
    )
    touchProject(projectId)
    return { id, name: clean, position, updated_at: t }
  },

  getDraft(id: string): Draft {
    const r = get<DraftMeta & { content_json: string }>(
      'SELECT id, name, position, updated_at, content_json FROM drafts WHERE id = ? AND deleted_at IS NULL',
      id
    )
    if (!r) throw new Error('Rascunho não encontrado (pode estar na lixeira).')
    const { content_json, ...meta } = r
    return { ...meta, content: JSON.parse(content_json) }
  },

  renameDraft(id: string, name: string): void {
    run('UPDATE drafts SET name = ? WHERE id = ?', name.trim() || 'Sem nome', id)
  },

  moveDraft(id: string, direction: -1 | 1): void {
    const r = get<{ project_id: string }>('SELECT project_id FROM drafts WHERE id = ?', id)
    if (r) swapPosition('drafts', id, direction, 'project_id = ?', [r.project_id])
  },

  saveDraft(id: string, content: unknown): void {
    tx(() => {
      const cur = get<{ content_json: string; project_id: string }>('SELECT content_json, project_id FROM drafts WHERE id = ? AND deleted_at IS NULL', id)
      if (!cur) throw new Error('Rascunho não encontrado (pode estar na lixeira).')
      const json = JSON.stringify(content)
      if (json === cur.content_json) return
      const t = now()
      const last = get<{ created_at: string }>('SELECT created_at FROM draft_versions WHERE draft_id = ? ORDER BY created_at DESC LIMIT 1', id)
      if (!last || Date.now() - Date.parse(last.created_at) > 10 * 60_000) {
        run('INSERT INTO draft_versions (id, draft_id, content_json, reason, created_at) VALUES (?, ?, ?, ?, ?)', uid(), id, cur.content_json, 'auto', t)
      }
      run('UPDATE drafts SET content_json = ?, updated_at = ? WHERE id = ?', json, t, id)
      touchProject(cur.project_id)
    })
  },

  deleteDraft(id: string): void {
    run('UPDATE drafts SET deleted_at = ? WHERE id = ?', now(), id)
  },

  listDraftVersions(id: string): DraftVersion[] {
    return all<{ id: string; reason: DraftVersion['reason']; created_at: string; content_json: string }>(
      'SELECT id, reason, created_at, content_json FROM draft_versions WHERE draft_id = ? ORDER BY created_at DESC LIMIT 100',
      id
    ).map((v) => ({ id: v.id, reason: v.reason, created_at: v.created_at, preview: docPreview(JSON.parse(v.content_json)) }))
  },

  restoreDraftVersion(versionId: string): Draft {
    return tx(() => {
      const v = get<{ draft_id: string; content_json: string }>('SELECT draft_id, content_json FROM draft_versions WHERE id = ?', versionId)
      if (!v) throw new Error('Versão não encontrada.')
      const cur = get<{ content_json: string }>('SELECT content_json FROM drafts WHERE id = ?', v.draft_id)!
      const t = now()
      run(
        'INSERT INTO draft_versions (id, draft_id, content_json, reason, created_at) VALUES (?, ?, ?, ?, ?)',
        uid(),
        v.draft_id,
        cur.content_json,
        'antes-de-restaurar',
        t
      )
      run('UPDATE drafts SET content_json = ?, updated_at = ? WHERE id = ?', v.content_json, t, v.draft_id)
      return repo.getDraft(v.draft_id)
    })
  },

  // -------------------------------------------------------------- Cores

  createColor(projectId: string, name: string, hex: string): Color {
    const id = uid()
    const position = nextPosition('colors', 'project_id = ?', projectId)
    run('INSERT INTO colors (id, project_id, name, hex, position) VALUES (?, ?, ?, ?, ?)', id, projectId, name, hex, position)
    return { id, name, hex, position }
  },

  updateColor(id: string, name: string, hex: string): void {
    run('UPDATE colors SET name = ?, hex = ? WHERE id = ?', name, hex, id)
  },

  // -------------------------------------------------------------- Lixeira

  listTrash(projectId: string | null): TrashItem[] {
    const items: TrashItem[] = []
    for (const p of all<{ id: string; name: string; deleted_at: string }>(
      'SELECT id, name, deleted_at FROM projects WHERE deleted_at IS NOT NULL'
    )) {
      items.push({ kind: 'project', id: p.id, label: p.name, detail: 'Projeto inteiro', deleted_at: p.deleted_at })
    }
    if (projectId) {
      const titleField = get<{ id: string }>(
        "SELECT id FROM field_defs WHERE project_id = ? AND role = 'title' AND deleted_at IS NULL",
        projectId
      )?.id
      const titleOf = (sourceId: string): string => {
        if (!titleField) return 'Fonte'
        const v = get<{ value_json: string }>(
          'SELECT value_json FROM source_values WHERE source_id = ? AND field_id = ?',
          sourceId,
          titleField
        )
        return v ? String(JSON.parse(v.value_json)) : 'Fonte sem título'
      }
      for (const s of all<{ id: string; deleted_at: string; n: number }>(
        `SELECT s.id, s.deleted_at, (SELECT COUNT(*) FROM excerpts e WHERE e.source_id = s.id AND e.deleted_at IS NULL) AS n
         FROM sources s WHERE s.project_id = ? AND s.deleted_at IS NOT NULL`,
        projectId
      )) {
        items.push({ kind: 'source', id: s.id, label: titleOf(s.id), detail: `Fonte com ${s.n} trecho(s)`, deleted_at: s.deleted_at })
      }
      for (const e of all<{ id: string; source_id: string; text: string; deleted_at: string; sdel: string | null }>(
        `SELECT e.id, e.source_id, COALESCE(e.text_corrected, e.text_extracted) AS text, e.deleted_at, s.deleted_at AS sdel
         FROM excerpts e JOIN sources s ON s.id = e.source_id WHERE s.project_id = ? AND e.deleted_at IS NOT NULL`,
        projectId
      )) {
        items.push({
          kind: 'excerpt',
          id: e.id,
          label: e.text.length > 90 ? e.text.slice(0, 90) + '…' : e.text,
          detail: `Trecho de “${titleOf(e.source_id)}”`,
          deleted_at: e.deleted_at
        })
      }
      for (const c of all<{ id: string; name: string; deleted_at: string }>(
        'SELECT id, name, deleted_at FROM categories WHERE project_id = ? AND deleted_at IS NOT NULL',
        projectId
      )) {
        items.push({ kind: 'category', id: c.id, label: c.name, detail: 'Categoria', deleted_at: c.deleted_at })
      }
      for (const f of all<{ id: string; name: string; level: string; deleted_at: string }>(
        'SELECT id, name, level, deleted_at FROM field_defs WHERE project_id = ? AND deleted_at IS NOT NULL',
        projectId
      )) {
        items.push({
          kind: 'field',
          id: f.id,
          label: f.name,
          detail: f.level === 'source' ? 'Campo da fonte' : 'Campo do trecho',
          deleted_at: f.deleted_at
        })
      }
      for (const h of all<{ id: string; text: string; deleted_at: string }>(
        `SELECT h.id, h.text, h.deleted_at FROM highlights h JOIN source_files f ON f.id = h.source_file_id
         JOIN sources s ON s.id = f.source_id LEFT JOIN excerpts e ON e.id = h.excerpt_id
         WHERE s.project_id = ? AND h.deleted_at IS NOT NULL AND (h.excerpt_id IS NULL OR e.deleted_at IS NULL)`,
        projectId
      )) {
        const label = h.text || 'Marcação de área'
        items.push({
          kind: 'highlight',
          id: h.id,
          label: label.length > 90 ? label.slice(0, 90) + '…' : label,
          detail: 'Marcação no PDF',
          deleted_at: h.deleted_at
        })
      }
      for (const o of all<{ id: string; name: string; deleted_at: string }>(
        'SELECT id, name, deleted_at FROM options WHERE project_id = ? AND deleted_at IS NOT NULL',
        projectId
      )) {
        items.push({ kind: 'option', id: o.id, label: o.name, detail: 'Opção de menu', deleted_at: o.deleted_at })
      }
      for (const d of all<{ id: string; name: string; deleted_at: string; content_json: string }>(
        'SELECT id, name, deleted_at, content_json FROM drafts WHERE project_id = ? AND deleted_at IS NOT NULL',
        projectId
      )) {
        items.push({
          kind: 'draft',
          id: d.id,
          label: d.name,
          detail: `Rascunho · ${docPreview(JSON.parse(d.content_json), 70)}`,
          deleted_at: d.deleted_at
        })
      }
    }
    return items.sort((a, b) => b.deleted_at.localeCompare(a.deleted_at))
  },

  restore(kind: TrashKind, id: string): void {
    tx(() => {
      if (kind === 'excerpt') {
        const e = get<{ deleted_at: string | null }>('SELECT deleted_at FROM excerpts WHERE id = ?', id)
        if (e?.deleted_at)
          run('UPDATE highlights SET deleted_at = NULL WHERE excerpt_id = ? AND deleted_at = ?', id, e.deleted_at)
      }
      run(`UPDATE ${TRASH_TABLE[kind]} SET deleted_at = NULL WHERE id = ?`, id)
    })
  },

  /** Exclusão definitiva (só a partir da lixeira, com confirmação na interface). */
  purge(kind: TrashKind, id: string): void {
    tx(() => {
      const table = TRASH_TABLE[kind]
      const isDeleted = get(`SELECT 1 FROM ${table} WHERE id = ? AND deleted_at IS NOT NULL`, id)
      if (!isDeleted) throw new Error('Só é possível excluir definitivamente itens que estão na lixeira')
      if (kind === 'option') {
        run('UPDATE excerpts SET objective_id = NULL WHERE objective_id = ?', id)
        run('DELETE FROM source_values WHERE value_json = ?', JSON.stringify(id))
      }
      run(`DELETE FROM ${table} WHERE id = ?`, id)
    })
  }
}

const EMPTY_DOC = { type: 'doc', content: [{ type: 'paragraph' }] }

export function putPageText(fileId: string, page: number, origin: 'pdf' | 'ocr', text: string, ocr: OcrLine[] | null): void {
  run('DELETE FROM page_texts WHERE file_id = ? AND page = ?', fileId, page)
  run('DELETE FROM page_texts_fts WHERE file_id = ? AND page = ?', fileId, page)
  run(
    'INSERT INTO page_texts (file_id, page, origin, text, ocr_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    fileId,
    page,
    origin,
    text,
    ocr ? JSON.stringify(ocr) : null,
    now()
  )
  if (text.trim()) run('INSERT INTO page_texts_fts (text, file_id, page) VALUES (?, ?, ?)', text, fileId, page)
}

/** Começo do texto de um documento do editor (para listar versões e a lixeira). */
function docPreview(doc: unknown, max = 140): string {
  const parts: string[] = []
  const walk = (n: { type?: string; text?: string; attrs?: { text?: string }; content?: unknown[] }): void => {
    if (parts.join(' ').length > max) return
    if (n.text) parts.push(n.text)
    if (n.type === 'citation' && n.attrs?.text) parts.push(`“${n.attrs.text}”`)
    n.content?.forEach((c) => walk(c as typeof n))
  }
  walk(doc as Parameters<typeof walk>[0])
  const s = parts.join(' ').replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max) + '…' : s || '(vazio)'
}

const TRASH_TABLE: Record<TrashKind, string> = {
  project: 'projects',
  source: 'sources',
  excerpt: 'excerpts',
  category: 'categories',
  field: 'field_defs',
  option: 'options',
  highlight: 'highlights',
  draft: 'drafts'
}

/** Ordem do artigo: página, depois posição vertical e horizontal do início do trecho. */
export function anchorSortKey(anchor: Anchor): number {
  const first = [...anchor.rects].sort((a, b) => a.p - b.p || a.y - b.y || a.x - b.x)[0]
  if (!first) return 0
  return first.p * 1_000_000 + Math.round(first.y * 900_000) + first.x / 10
}

/** Trecho manual entra no fim da página informada (depois dos trechos marcados no PDF). */
function manualSortKey(sourceId: string, page: number): number {
  const base = page * 1_000_000 + 950_000
  const last = get<{ k: number | null }>(
    'SELECT MAX(sort_key) AS k FROM excerpts WHERE source_id = ? AND sort_key >= ? AND sort_key < ?',
    sourceId,
    base,
    (page + 1) * 1_000_000
  )
  return last?.k != null ? last.k + 1 : base
}

// ---------------------------------------------------------------- Dados fictícios de exemplo

function loadSampleData(projectId: string): void {
  const fields = all<{ id: string; role: string | null; name: string }>(
    'SELECT id, role, name FROM field_defs WHERE project_id = ?',
    projectId
  )
  const byRole = (role: string): string => fields.find((f) => f.role === role)!.id
  const byName = (name: string): string => fields.find((f) => f.name === name)!.id
  const optionId = (fieldId: string, name: string): string =>
    get<{ id: string }>('SELECT id FROM options WHERE list_key = ? AND name = ?', fieldId, name)!.id
  const cats = all<{ id: string; name: string }>('SELECT id, name FROM categories WHERE project_id = ?', projectId)
  const cat = (name: string): string => cats.find((c) => c.name === name)!.id
  const objectives = all<{ id: string }>(
    "SELECT id FROM options WHERE project_id = ? AND list_key = 'objectives' ORDER BY position",
    projectId
  )

  const set = (sourceId: string, fieldId: string, value: FieldValue): void => {
    run(
      "INSERT INTO source_values (source_id, field_id, value_json, origin, updated_at) VALUES (?, ?, ?, 'manual', ?)",
      sourceId,
      fieldId,
      JSON.stringify(value),
      now()
    )
  }

  const articles = [
    {
      title: 'Inteligência artificial e poder estatal',
      authors: [{ family: 'Costa', given: 'Ana' }],
      journal: 'Revista Fictícia de Relações Internacionais',
      date: { y: 2026, m: 7 },
      type: 'Artigo científico on-line',
      extra: { place: 'São Paulo', volume: '12', issue: '3', pages: '45-67', link: 'https://exemplo.org/artigos/ia-poder-estatal' } as Record<string, string>,
      status: 'Fichado',
      q1: 'Sim',
      q1text: 'Trata a IA como multiplicador de capacidades estatais.',
      excerpts: [
        { cat: 'Teorias', page: 4, text: 'O poder estatal é aqui entendido como a capacidade de um Estado de formular e implementar seus objetivos.', comment: 'Definir conceito', obj: 0 },
        { cat: 'Evidências', page: 6, text: 'Entre 2020 e 2025, observou-se um crescimento significativo dos investimentos públicos em pesquisa em IA.', comment: 'Comparar países', obj: 1 },
        { cat: 'Conclusões', page: 9, text: 'A capacidade derivada da IA só se converte em poder efetivo quando acompanhada por instituições robustas.', comment: 'Relacionar ao objetivo', obj: 2 },
        { cat: 'Teorias', page: 5, text: 'A IA pode ser vista como um multiplicador de capacidades, ao ampliar a eficiência do uso de recursos.', comment: '', obj: null }
      ]
    },
    {
      title: 'Autonomia tecnológica e competição entre potências',
      authors: [
        { family: 'Lima', given: 'Bruno' },
        { family: 'Souza', given: 'Carla' }
      ],
      journal: '',
      date: { y: 2026 },
      type: 'Livro',
      extra: { place: 'Rio de Janeiro', publisher: 'Editora Fictícia', edition: '2' } as Record<string, string>,
      status: 'Lido',
      q1: 'Não',
      q1text: '',
      excerpts: [
        { cat: 'Argumento central', page: 2, text: 'A autonomia tecnológica tornou-se condição para a autonomia estratégica.', comment: '', obj: null },
        { cat: 'Evidências', page: 5, text: 'A infraestrutura de dados concentra-se em poucos países.', comment: 'Ver dados de 2024', obj: 1 },
        { cat: 'China v. USA', page: 7, text: 'A disputa por semicondutores define o ritmo da competição.', comment: '', obj: 3 }
      ]
    },
    {
      title: 'Governança da IA no Sul Global',
      authors: [{ family: 'Brasil. Ministério Fictício da Ciência', given: '', org: true }],
      journal: '',
      date: { y: 2025, m: 3 },
      type: 'Documento oficial on-line',
      extra: { place: 'Brasília', link: 'https://exemplo.gov/governanca-ia' } as Record<string, string>,
      status: 'Ler',
      q1: null,
      q1text: '',
      excerpts: []
    }
  ]

  articles.forEach((a, idx) => {
    const sid = uid()
    const t = new Date(Date.now() + idx).toISOString()
    run('INSERT INTO sources (id, project_id, created_at, updated_at) VALUES (?, ?, ?, ?)', sid, projectId, t, t)
    set(sid, byRole('title'), a.title)
    set(sid, byRole('authors'), a.authors)
    if (a.journal) set(sid, byRole('journal'), a.journal)
    set(sid, byRole('pub_date'), a.date)
    set(sid, byRole('access_date'), { y: 2026, m: 12, d: 5 })
    set(sid, byRole('source_type'), optionId(byRole('source_type'), a.type))
    for (const [role, value] of Object.entries(a.extra)) set(sid, byRole(role), value)
    set(sid, byRole('read_status'), optionId(byRole('read_status'), a.status))
    if (a.q1) set(sid, byName('Descreve papel da IA como instrumento de poder?'), a.q1)
    if (a.q1text) set(sid, byName('Se sim, como?'), a.q1text)
    a.excerpts.forEach((e, j) => {
      const eid = uid()
      run(
        `INSERT INTO excerpts (id, source_id, page_start, page_end, sort_key, text_extracted, is_manual, comment, objective_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
        eid,
        sid,
        e.page,
        e.page,
        e.page * 1_000_000 + j,
        e.text,
        e.comment,
        e.obj != null ? objectives[e.obj].id : null,
        t,
        t
      )
      run('INSERT INTO excerpt_categories (excerpt_id, category_id, is_primary) VALUES (?, ?, 1)', eid, cat(e.cat))
    })
  })
}
