import type { Anchor, AnchorRect, Excerpt, Highlight, ProjectData } from '@shared/types'

function contains(a: AnchorRect, b: AnchorRect): boolean {
  const e = 0.002
  return a.p === b.p && b.x >= a.x - e && b.y >= a.y - e && b.x + b.w <= a.x + a.w + e && b.y + b.h <= a.y + a.h + e
}

/** Junta os retângulos da seleção em um por linha e descarta caixas espúrias. */
export function mergeRects(rects: AnchorRect[]): AnchorRect[] {
  const valid = rects.filter((r) => r.w > 0.0015 && r.h > 0.002)
  if (valid.length === 0) return []
  const hs = valid.map((r) => r.h).sort((a, b) => a - b)
  const median = hs[Math.floor(hs.length / 2)]
  let list = valid.filter((r) => r.h <= median * 2.5)
  list = list.filter((r, i) => !list.some((o, j) => j !== i && contains(o, r) && (!contains(r, o) || j < i)))
  list.sort((a, b) => a.p - b.p || a.y + a.h / 2 - (b.y + b.h / 2) || a.x - b.x)
  const out: AnchorRect[] = []
  for (const r of list) {
    const last = out[out.length - 1]
    const sameLine =
      last &&
      last.p === r.p &&
      Math.abs(last.y + last.h / 2 - (r.y + r.h / 2)) < Math.min(last.h, r.h) * 0.6 &&
      r.x <= last.x + last.w + 0.02
    if (sameLine) {
      const x1 = Math.min(last.x, r.x)
      const y1 = Math.min(last.y, r.y)
      const x2 = Math.max(last.x + last.w, r.x + r.w)
      const y2 = Math.max(last.y + last.h, r.y + r.h)
      Object.assign(last, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 })
    } else {
      out.push({ ...r })
    }
  }
  return out.map((r) => ({
    p: r.p,
    x: round(r.x),
    y: round(r.y),
    w: round(r.w),
    h: round(r.h)
  }))
}

function round(n: number): number {
  return Math.round(n * 100000) / 100000
}

/** Limpa o texto copiado do PDF: junta palavras quebradas por hífen no fim da linha e espaços. */
export function cleanText(raw: string): string {
  return raw
    .replace(/­/g, '')
    .replace(/(\p{L})-[ \t]*\r?\n[ \t]*(\p{Ll})/gu, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()
}

export function anchorPages(anchor: Anchor): { start: number; end: number } {
  const pages = anchor.rects.map((r) => r.p)
  return { start: Math.min(...pages), end: Math.max(...pages) }
}

/** Cores de um destaque: a da categoria principal primeiro; destaque comum usa a própria cor. */
export function highlightColors(data: ProjectData, h: Highlight, excerpt: Excerpt | undefined): string[] {
  const hexOf = (colorId: string | null | undefined): string | undefined =>
    data.colors.find((c) => c.id === colorId)?.hex
  if (!h.excerpt_id) return [hexOf(h.color_id) ?? '#FFFF80']
  if (!excerpt) return ['#D4D9DB']
  const cats = excerpt.category_ids
    .map((id) => data.categories.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => !!c)
  const list = cats.map((c) => hexOf(c.color_id)).filter((x): x is string => !!x)
  return list.length ? list : ['#D4D9DB']
}

export function hitTest(highlights: Highlight[], page: number, px: number, py: number): Highlight | undefined {
  const tol = 0.003
  const hits = highlights.filter((h) =>
    h.anchor.rects.some(
      (r) => r.p === page && px >= r.x - tol && px <= r.x + r.w + tol && py >= r.y - tol && py <= r.y + r.h + tol
    )
  )
  return hits[hits.length - 1]
}
