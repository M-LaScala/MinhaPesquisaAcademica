import type { FieldDef } from '@shared/types'

export interface SubDef {
  key: string
  label: string
  width: number
  field?: FieldDef
}

/** As cinco colunas de cada categoria, nesta ordem. */
export const BASE_SUBS: SubDef[] = [
  { key: 'text', label: 'Trecho', width: 250 },
  { key: 'comment', label: 'Comentários', width: 190 },
  { key: 'synthesis', label: 'Síntese', width: 190 },
  { key: 'cross_note', label: 'Nota de análise entre fontes', width: 210 },
  { key: 'objective', label: 'Objetivo específico relacionado', width: 160 }
]
