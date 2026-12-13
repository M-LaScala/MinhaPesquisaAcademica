// Extensões do editor de rascunhos.
import { Extension, Node, mergeAttributes } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { CitationView } from './CitationView'

export type CitationKind = 'literal' | 'sintese' | 'comentario'

export interface CitationAttrs {
  excerptId: string
  sourceId: string
  kind: CitationKind
  /** Texto congelado no momento da inserção (não muda sozinho se a origem mudar). */
  text: string
  /** Citação autor-data sem parênteses: "COSTA, 2026, p. 4". */
  cite: string
}

export function citationDisplay(a: CitationAttrs): string {
  if (a.kind === 'literal') return `“${a.text}” (${a.cite})`
  if (a.kind === 'comentario') return `[Comentário sobre ${a.cite}: ${a.text}]`
  return `${a.text} (${a.cite})`
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    paragraphSpacing: {
      setSpacing: (lineHeight: string | null) => ReturnType
    }
  }
}

/** Trecho inserido com identificação de origem (literal, síntese ou comentário). */
export const Citation = Node.create({
  name: 'citation',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    const attr = (name: string, def: string) => ({
      default: def,
      parseHTML: (el: HTMLElement) => el.getAttribute(`data-${name}`) ?? def,
      renderHTML: (a: Record<string, string>) => ({ [`data-${name}`]: a[name] })
    })
    return {
      excerptId: attr('excerptId', ''),
      sourceId: attr('sourceId', ''),
      kind: attr('kind', 'literal'),
      text: attr('text', ''),
      cite: attr('cite', '')
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-citation]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    const a = node.attrs as CitationAttrs
    return ['span', mergeAttributes(HTMLAttributes, { 'data-citation': '', class: `cit cit-${a.kind}` }), citationDisplay(a)]
  },

  renderText({ node }) {
    return citationDisplay(node.attrs as CitationAttrs)
  },

  addNodeView() {
    return ReactNodeViewRenderer(CitationView, { as: 'span', className: 'cit-wrap' })
  }
})

/** Espaçamento entre linhas por parágrafo (simples, 1,5, duplo). */
export const ParagraphSpacing = Extension.create({
  name: 'paragraphSpacing',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.lineHeight || null,
            renderHTML: (a: Record<string, unknown>) => (a.lineHeight ? { style: `line-height: ${a.lineHeight}` } : {})
          }
        }
      }
    ]
  },
  addCommands() {
    return {
      setSpacing:
        (lineHeight) =>
        ({ commands }) => {
          commands.updateAttributes('paragraph', { lineHeight })
          commands.updateAttributes('heading', { lineHeight })
          return true
        }
    }
  }
})
