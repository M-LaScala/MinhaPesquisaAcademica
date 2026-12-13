// Configuração inicial de um projeto novo. Tudo aqui é editável pela usuária depois:
// nada disto é regra do software.
import type { FieldRole, FieldType } from '@shared/types'
import { REF_TYPES } from '@shared/abnt'

export const DEFAULT_PALETTE: { name: string; hex: string }[] = [
  { name: 'Verde pastel', hex: '#D8FFA2' },
  { name: 'Verde neon', hex: '#00FF00' },
  { name: 'Verde', hex: '#208000' },
  { name: 'Azul pastel', hex: '#B2EBFF' },
  { name: 'Azul neon', hex: '#00F4FF' },
  { name: 'Azul', hex: '#1654B8' },
  { name: 'Roxo pastel', hex: '#CFB5F3' },
  { name: 'Roxo neon', hex: '#A600FF' },
  { name: 'Roxo uva', hex: '#95007D' },
  { name: 'Rosa pastel', hex: '#FFD6F2' },
  { name: 'Rosa neon', hex: '#FF00B1' },
  { name: 'Vermelho', hex: '#CC1100' },
  { name: 'Bordô', hex: '#760000' },
  { name: 'Laranja pastel', hex: '#FFA042' },
  { name: 'Laranja', hex: '#FF6000' },
  { name: 'Amarelo pastel', hex: '#FFFF80' },
  { name: 'Amarelo', hex: '#FFEC00' },
  { name: 'Cinza clarinho', hex: '#D4D9DB' },
  { name: 'Cinza', hex: '#9EA0A3' },
  { name: 'Marrom', hex: '#78511D' }
]

/** Categorias iniciais e a cor sugerida (nome da cor na paleta). Mapeamento provisório. */
export const DEFAULT_CATEGORIES: { name: string; color: string }[] = [
  { name: 'Argumento central', color: 'Azul pastel' },
  { name: 'Conclusões', color: 'Rosa pastel' },
  { name: 'Teorias', color: 'Roxo pastel' },
  { name: 'Conceitos e definições', color: 'Amarelo pastel' },
  { name: 'Palavras-chave', color: 'Cinza clarinho' },
  { name: 'Metodologia e desenho da pesquisa', color: 'Laranja pastel' },
  { name: 'Evidências', color: 'Verde pastel' },
  { name: 'Casos e mecanismos – país 1', color: 'Azul neon' },
  { name: 'Casos e mecanismos – país 2', color: 'Verde neon' },
  { name: 'Casos e mecanismos – país 3', color: 'Rosa neon' },
  { name: 'Casos e mecanismos – país 4', color: 'Amarelo' },
  { name: 'China v. USA', color: 'Vermelho' },
  { name: 'Gaps, limitações e debates', color: 'Laranja' }
]

export interface TemplateField {
  name: string
  type: FieldType
  role?: FieldRole
  hidden?: boolean
  options?: (string | { name: string; tkey: string })[]
}

/** Tipos de fonte iniciais; `tkey` liga o tipo ao modelo de referência (o nome pode ser trocado). */
export const SOURCE_TYPE_OPTIONS: { name: string; tkey: string }[] = REF_TYPES.map((t) => ({ name: t.label, tkey: t.key }))

export const READ_STATUS_OPTIONS = ['Ler', 'Lendo', 'Lido', 'Fichado', 'Descartado']

/**
 * Campos gerais da fonte. `hidden` = só oculto na tabela (continua na ficha da fonte e pode ser
 * mostrado em "Colunas"). Por padrão a tabela mostra o mesmo que a planilha de referência.
 */
export const DEFAULT_SOURCE_FIELDS: TemplateField[] = [
  { name: 'Título', type: 'text', role: 'title' },
  { name: 'Subtítulo', type: 'text', role: 'subtitle', hidden: true },
  { name: 'Autores', type: 'authors', role: 'authors' },
  { name: 'Nome do periódico', type: 'text', role: 'journal', hidden: true },
  { name: 'Editora', type: 'text', role: 'publisher', hidden: true },
  { name: 'Local', type: 'text', role: 'place', hidden: true },
  { name: 'Volume (v.)', type: 'text', role: 'volume', hidden: true },
  { name: 'Número/fascículo (n.)', type: 'text', role: 'issue', hidden: true },
  { name: 'Edição', type: 'text', role: 'edition', hidden: true },
  { name: 'Páginas (inicial–final)', type: 'text', role: 'pages', hidden: true },
  { name: 'Título do livro (capítulos)', type: 'text', role: 'container_title', hidden: true },
  { name: 'Organizadores do livro (capítulos)', type: 'authors', role: 'container_authors', hidden: true },
  { name: 'Descrição física (ex.: 250 p.; 1 vídeo (12 min))', type: 'text', role: 'extent', hidden: true },
  { name: 'Data de publicação', type: 'date', role: 'pub_date' },
  { name: 'Jurisdição', type: 'text', role: 'jurisdiction', hidden: true },
  { name: 'Órgão', type: 'text', role: 'organ', hidden: true },
  { name: 'Subdivisão', type: 'text', role: 'subdivision', hidden: true },
  { name: 'Link', type: 'url', role: 'link', hidden: true },
  { name: 'DOI', type: 'text', role: 'doi', hidden: true },
  { name: 'Data de acesso', type: 'date', role: 'access_date' },
  { name: 'Tipo de fonte', type: 'select', role: 'source_type', options: SOURCE_TYPE_OPTIONS, hidden: true },
  { name: 'Referência ABNT', type: 'reference', role: 'reference' },
  { name: 'Descreve papel da IA como instrumento de poder?', type: 'yesno', hidden: true },
  { name: 'Se sim, como?', type: 'longtext', hidden: true },
  {
    name: 'Relação entre inovação tecnológica e equilíbrio de poder entre Estados?',
    type: 'yesno',
    hidden: true
  },
  { name: 'Se sim, qual a relação identificada?', type: 'longtext', hidden: true },
  { name: 'Status de leitura', type: 'select', role: 'read_status', options: READ_STATUS_OPTIONS },
  { name: 'Motivo do descarte', type: 'longtext', role: 'discard_reason', hidden: true }
]

export const DEFAULT_OBJECTIVES = ['Objetivo 1', 'Objetivo 2', 'Objetivo 3', 'Objetivo 4']
