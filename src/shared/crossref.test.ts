import { describe, expect, it } from 'vitest'
import { fromCrossref, normalizeDoi } from './crossref'

describe('importação do Crossref', () => {
  it('artigo: mapeia autores, periódico, volume, páginas e data parcial', () => {
    const r = fromCrossref({
      DOI: '10.1234/ABC.5',
      URL: 'https://doi.org/10.1234/abc.5',
      type: 'journal-article',
      title: ['Artificial <i>intelligence</i> and   state power'],
      'container-title': ['Journal of Fictional Studies'],
      author: [{ given: 'Ana', family: 'Costa' }, { name: 'Fictional Lab' }],
      volume: '12',
      issue: '3',
      page: '10-25',
      publisher: 'Fictional Publisher',
      issued: { 'date-parts': [[2024, 5]] }
    })
    expect(r.type).toBe('artigo_online')
    expect(r.data).toEqual({
      title: 'Artificial intelligence and state power',
      authors: [
        { family: 'Costa', given: 'Ana' },
        { family: 'Fictional Lab', given: '', org: true }
      ],
      journal: 'Journal of Fictional Studies',
      volume: '12',
      issue: '3',
      pages: '10-25',
      pub_date: { y: 2024, m: 5 },
      doi: '10.1234/abc.5',
      link: 'https://doi.org/10.1234/abc.5'
    })
  })

  it('capítulo: título do livro e organizadores vão para os campos do livro', () => {
    const r = fromCrossref({
      type: 'book-chapter',
      title: ['A chapter'],
      'container-title': ['The Book'],
      editor: [{ given: 'Rui', family: 'Pereira' }],
      publisher: 'Editora',
      issued: { 'date-parts': [[2019]] }
    })
    expect(r.type).toBe('capitulo')
    expect(r.data.container_title).toBe('The Book')
    expect(r.data.container_authors).toEqual([{ family: 'Pereira', given: 'Rui' }])
    expect(r.data.journal).toBeUndefined()
    expect(r.data.pub_date).toEqual({ y: 2019 })
  })

  it('reconhece DOI em link ou texto', () => {
    expect(normalizeDoi('https://doi.org/10.1590/s0102-69922012000100005.')).toBe('10.1590/s0102-69922012000100005')
    expect(normalizeDoi('doi: 10.1000/xyz123')).toBe('10.1000/xyz123')
    expect(normalizeDoi('sem doi')).toBe('')
  })
})
