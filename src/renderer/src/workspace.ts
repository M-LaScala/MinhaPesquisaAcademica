// Área de trabalho: até 3 painéis, cada um mostrando uma área (PDF, tabela, temas, rascunho...).
// Os painéis ficam sempre montados: trocar de layout ou maximizar não perde posição nem texto em edição.

export type Area = 'projects' | 'library' | 'reader' | 'review' | 'themes' | 'drafts' | 'settings'

export type LayoutKind = 'single' | 'two' | 'three' | 'bigLeft' | 'bottomBig'

export const LAYOUTS: { kind: LayoutKind; label: string; panels: number }[] = [
  { kind: 'single', label: '1 área', panels: 1 },
  { kind: 'two', label: '2 lado a lado', panels: 2 },
  { kind: 'three', label: '3 colunas', panels: 3 },
  { kind: 'bigLeft', label: '1 grande à esquerda + 2 empilhadas', panels: 3 },
  { kind: 'bottomBig', label: '2 em cima + 1 maior embaixo', panels: 3 }
]

export interface Panel {
  id: string
  area: Area
  /** PDF aberto neste painel (área Leitura). */
  fileId: string | null
  /** Rascunho aberto neste painel (área Rascunhos). */
  draftId: string | null
}

export interface Workspace {
  layout: LayoutKind
  panels: Panel[]
  focused: string
  maximized: string | null
  /** Divisórias: posição relativa (0–1) das colunas e da linha. */
  split: { c1: number; c2: number; r: number }
}

export const DEFAULT_WORKSPACE: Workspace = {
  layout: 'single',
  panels: [
    { id: 'p1', area: 'review', fileId: null, draftId: null },
    { id: 'p2', area: 'reader', fileId: null, draftId: null },
    { id: 'p3', area: 'drafts', fileId: null, draftId: null }
  ],
  focused: 'p1',
  maximized: null,
  split: { c1: 0.5, c2: 0.75, r: 0.5 }
}

export function visibleCount(w: Workspace): number {
  return LAYOUTS.find((l) => l.kind === w.layout)?.panels ?? 1
}

export function visiblePanels(w: Workspace): Panel[] {
  if (w.maximized) return w.panels.filter((p) => p.id === w.maximized)
  return w.panels.slice(0, visibleCount(w))
}

/**
 * Escolhe o painel onde uma área deve aparecer: um painel visível que já a mostra; senão o painel em foco,
 * mas sem tirar um rascunho da tela se houver outro painel disponível.
 */
export function panelFor(w: Workspace, area: Area): Panel {
  const vis = visiblePanels(w)
  const focused = vis.find((p) => p.id === w.focused) ?? vis[0]
  if (focused.area === area) return focused
  const showing = vis.find((p) => p.area === area)
  if (showing) return showing
  if (focused.area === 'drafts') {
    const other = vis.find((p) => p.area !== 'drafts')
    if (other) return other
  }
  return focused
}

export function updatePanel(w: Workspace, id: string, patch: Partial<Panel>): Workspace {
  return { ...w, panels: w.panels.map((p) => (p.id === id ? { ...p, ...patch } : p)) }
}

const KEY = 'minha-pesquisa:area-de-trabalho'

export function loadWorkspace(): Workspace {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return DEFAULT_WORKSPACE
    const w = JSON.parse(raw) as Workspace
    if (!Array.isArray(w.panels) || w.panels.length !== 3) return DEFAULT_WORKSPACE
    return { ...DEFAULT_WORKSPACE, ...w, maximized: null }
  } catch {
    return DEFAULT_WORKSPACE
  }
}

export function saveWorkspace(w: Workspace): void {
  localStorage.setItem(KEY, JSON.stringify(w))
}
