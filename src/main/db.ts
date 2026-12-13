// Banco SQLite local (módulo nativo do Node, sem compilação). Um arquivo só, transacional.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

let db: DatabaseSync | null = null

export function getDb(): DatabaseSync {
  if (!db) throw new Error('Banco de dados não está aberto')
  return db
}

export function openDb(file: string): void {
  db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;')
  migrate()
}

export function closeDb(): void {
  if (db) {
    db.close()
    db = null
  }
}

type Param = SQLInputValue | undefined | boolean

function norm(params: Param[]): SQLInputValue[] {
  return params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p))
}

export function all<T>(sql: string, ...params: Param[]): T[] {
  return getDb().prepare(sql).all(...norm(params)) as T[]
}

export function get<T>(sql: string, ...params: Param[]): T | undefined {
  return getDb().prepare(sql).get(...norm(params)) as T | undefined
}

export function run(sql: string, ...params: Param[]): number {
  return Number(getDb().prepare(sql).run(...norm(params)).changes)
}

let depth = 0
/** Executa `fn` numa transação: ou tudo é gravado, ou nada. */
export function tx<T>(fn: () => T): T {
  const d = getDb()
  if (depth > 0) {
    depth++
    try {
      return fn()
    } finally {
      depth--
    }
  }
  depth++
  d.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    d.exec('COMMIT')
    return result
  } catch (err) {
    d.exec('ROLLBACK')
    throw err
  } finally {
    depth--
  }
}

// Migrações versionadas: nunca editar uma migração já publicada, só acrescentar novas.
const MIGRATIONS: string[] = [
  /* v1 */ `
  CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    view_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE colors (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    hex TEXT NOT NULL,
    position INTEGER NOT NULL
  );

  CREATE TABLE categories (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color_id TEXT REFERENCES colors(id) ON DELETE SET NULL,
    position INTEGER NOT NULL,
    hidden INTEGER NOT NULL DEFAULT 0,
    collapsed INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT
  );

  CREATE TABLE field_defs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    level TEXT NOT NULL CHECK (level IN ('source', 'excerpt')),
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    role TEXT,
    position INTEGER NOT NULL,
    hidden INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT
  );

  CREATE TABLE options (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    list_key TEXT NOT NULL,
    name TEXT NOT NULL,
    position INTEGER NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE sources (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE source_values (
    source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    field_id TEXT NOT NULL REFERENCES field_defs(id) ON DELETE CASCADE,
    value_json TEXT NOT NULL,
    origin TEXT NOT NULL DEFAULT 'manual',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (source_id, field_id)
  );

  CREATE TABLE excerpts (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    page_start INTEGER,
    page_end INTEGER,
    printed_page TEXT,
    sort_key REAL NOT NULL,
    anchor_json TEXT,
    text_extracted TEXT NOT NULL DEFAULT '',
    text_corrected TEXT,
    is_manual INTEGER NOT NULL DEFAULT 0,
    comment TEXT NOT NULL DEFAULT '',
    synthesis TEXT NOT NULL DEFAULT '',
    cross_note TEXT NOT NULL DEFAULT '',
    objective_id TEXT REFERENCES options(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE excerpt_categories (
    excerpt_id TEXT NOT NULL REFERENCES excerpts(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    is_primary INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (excerpt_id, category_id)
  );

  CREATE TABLE excerpt_values (
    excerpt_id TEXT NOT NULL REFERENCES excerpts(id) ON DELETE CASCADE,
    field_id TEXT NOT NULL REFERENCES field_defs(id) ON DELETE CASCADE,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (excerpt_id, field_id)
  );

  CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT);

  CREATE INDEX idx_sources_project ON sources(project_id);
  CREATE INDEX idx_excerpts_source ON excerpts(source_id, sort_key);
  CREATE INDEX idx_excat_category ON excerpt_categories(category_id);
  CREATE INDEX idx_fields_project ON field_defs(project_id, level, position);
  `,
  /* v2: PDFs anexados, destaques e localização dos trechos */ `
  CREATE TABLE source_files (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    stored_name TEXT NOT NULL,
    original_name TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    size INTEGER NOT NULL,
    page_count INTEGER,
    has_text INTEGER,
    last_page INTEGER,
    created_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX idx_files_source ON source_files(source_id);
  CREATE INDEX idx_files_sha ON source_files(sha256);

  ALTER TABLE excerpts ADD COLUMN source_file_id TEXT REFERENCES source_files(id) ON DELETE SET NULL;

  CREATE TABLE highlights (
    id TEXT PRIMARY KEY,
    source_file_id TEXT NOT NULL REFERENCES source_files(id) ON DELETE CASCADE,
    excerpt_id TEXT REFERENCES excerpts(id) ON DELETE CASCADE,
    color_id TEXT REFERENCES colors(id) ON DELETE SET NULL,
    anchor_json TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX idx_highlights_file ON highlights(source_file_id);
  CREATE INDEX idx_highlights_excerpt ON highlights(excerpt_id);
  `
]

function migrate(): void {
  const d = getDb()
  const current = (d.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
  for (let v = current; v < MIGRATIONS.length; v++) {
    d.exec('BEGIN IMMEDIATE')
    try {
      d.exec(MIGRATIONS[v])
      d.exec(`PRAGMA user_version = ${v + 1}`)
      d.exec('COMMIT')
    } catch (err) {
      d.exec('ROLLBACK')
      throw err
    }
  }
}

export function getMeta(key: string): string | null {
  return get<{ value: string }>('SELECT value FROM app_meta WHERE key = ?', key)?.value ?? null
}

export function setMeta(key: string, value: string): void {
  run(
    'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value
  )
}
