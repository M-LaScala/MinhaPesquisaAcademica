import { describe, expect, it } from 'vitest'
import { citeText, formatReference, manualReference, referenceMarkup, type BiblioData } from './abnt'

const ref = (d: BiblioData, t: Parameters<typeof formatReference>[1]) => formatReference(d, t)
const bold = (d: BiblioData, t: Parameters<typeof formatReference>[1]) =>
  formatReference(d, t)
    .segments.filter((s) => s.b)
    .map((s) => s.t)

describe('referência ABNT por tipo de fonte', () => {
  it('artigo científico on-line completo', () => {
    const d: BiblioData = {
      authors: [
        { family: 'Costa', given: 'Ana' },
        { family: 'Lima', given: 'Bruno' }
      ],
      title: 'Inteligência artificial e poder',
      subtitle: 'uma análise',
      journal: 'Revista de Relações Internacionais',
      place: 'São Paulo',
      volume: '12',
      issue: '3',
      pages: '10–25',
      pub_date: { y: 2026, m: 7 },
      doi: 'https://doi.org/10.1234/abc',
      link: 'https://exemplo.org/artigo',
      access_date: { y: 2026, m: 12, d: 5 }
    }
    const r = ref(d, 'artigo_online')
    expect(r.text).toBe(
      'COSTA, Ana; LIMA, Bruno. Inteligência artificial e poder: uma análise. Revista de Relações Internacionais, São Paulo, v. 12, n. 3, p. 10-25, jul. 2026. DOI: 10.1234/abc. Disponível em: https://exemplo.org/artigo. Acesso em: 5 dez. 2026.'
    )
    expect(bold(d, 'artigo_online')).toEqual(['Revista de Relações Internacionais'])
    expect(r.pending).toEqual([])
  })

  it('artigo impresso não pede link nem data de acesso', () => {
    const r = ref(
      { authors: [{ family: 'Silva', given: 'João' }], title: 'Título', journal: 'Periódico', pub_date: { y: 2020 } },
      'artigo_impresso'
    )
    expect(r.text).toBe('SILVA, João. Título. Periódico, 2020.')
    expect(r.pending).toEqual([])
  })

  it('livro com edição, título em negrito e subtítulo sem negrito', () => {
    const d: BiblioData = {
      authors: [{ family: 'Silva', given: 'João' }],
      title: 'Poder e tecnologia',
      subtitle: 'ensaios',
      edition: '2',
      place: 'Rio de Janeiro',
      publisher: 'Editora Fictícia',
      pub_date: { y: 2020 }
    }
    expect(ref(d, 'livro').text).toBe('SILVA, João. Poder e tecnologia: ensaios. 2. ed. Rio de Janeiro: Editora Fictícia, 2020.')
    expect(bold(d, 'livro')).toEqual(['Poder e tecnologia'])
  })

  it('primeira edição não aparece', () => {
    const r = ref({ authors: [{ family: 'A', given: 'B' }], title: 'T', edition: '1. ed.', place: 'L', publisher: 'E', pub_date: { y: 2001 } }, 'livro')
    expect(r.text).toBe('A, B. T. L: E, 2001.')
  })

  it('livro sem local e editora usa [S. l.] e [s. n.] e aponta pendência', () => {
    const r = ref({ authors: [{ family: 'Silva', given: 'João' }], title: 'Livro', pub_date: { y: 2020 } }, 'livro')
    expect(r.text).toBe('SILVA, João. Livro. [S. l.]: [s. n.], 2020.')
    expect(r.pending).toEqual(['place', 'publisher'])
  })

  it('capítulo de livro com organizador e páginas', () => {
    const d: BiblioData = {
      authors: [{ family: 'Souza', given: 'Ana' }],
      title: 'A IA no Estado',
      container_authors: [{ family: 'Pereira', given: 'Rui' }],
      container_title: 'Estado e tecnologia',
      place: 'São Paulo',
      publisher: 'Editora Z',
      pub_date: { y: 2019 },
      pages: '33-50'
    }
    expect(ref(d, 'capitulo').text).toBe(
      'SOUZA, Ana. A IA no Estado. In: PEREIRA, Rui (org.). Estado e tecnologia. São Paulo: Editora Z, 2019. p. 33-50.'
    )
    expect(bold(d, 'capitulo')).toEqual(['Estado e tecnologia'])
  })

  it('sem autoria: entrada pelo título com a primeira palavra em maiúsculas, sem negrito, e pendência', () => {
    const r = ref({ title: 'Inteligência artificial hoje', journal: 'Revista', pub_date: { y: 2024 } }, 'artigo_impresso')
    expect(r.text).toBe('INTELIGÊNCIA artificial hoje. Revista, 2024.')
    expect(r.pending).toContain('authors')
  })

  it('autoria institucional e documento oficial pela jurisdição', () => {
    const inst = ref(
      { authors: [{ family: 'Brasil. Ministério Fictício da Ciência', given: '', org: true }], title: 'Plano', place: 'Brasília', pub_date: { y: 2025, m: 3 }, link: 'https://gov.br/x', access_date: { y: 2026, m: 1, d: 2 } },
      'doc_oficial'
    )
    expect(inst.text).toBe(
      'BRASIL. Ministério Fictício da Ciência. Plano. Brasília, mar. 2025. Disponível em: https://gov.br/x. Acesso em: 2 jan. 2026.'
    )
    const jur = ref(
      { jurisdiction: 'Brasil', organ: 'Ministério da Ciência', title: 'Estratégia brasileira de IA', place: 'Brasília', publisher: 'MCTI', pub_date: { y: 2021 }, link: 'https://gov.br/ebia', access_date: { y: 2026, m: 5, d: 10 } },
      'doc_oficial'
    )
    expect(jur.text).toBe(
      'BRASIL. Ministério da Ciência. Estratégia brasileira de IA. Brasília: MCTI, 2021. Disponível em: https://gov.br/ebia. Acesso em: 10 maio 2026.'
    )
    expect(jur.pending).toEqual([])
  })

  it('notícia on-line com data completa e veículo em negrito', () => {
    const d: BiblioData = {
      authors: [{ family: 'Rocha', given: 'Lia' }],
      title: 'Governo lança plano de IA',
      journal: 'Jornal Fictício',
      place: 'São Paulo',
      pub_date: { y: 2025, m: 6, d: 3 },
      link: 'https://jornal.example/noticia',
      access_date: { y: 2025, m: 6, d: 4 }
    }
    expect(ref(d, 'noticia').text).toBe(
      'ROCHA, Lia. Governo lança plano de IA. Jornal Fictício, São Paulo, 3 jun. 2025. Disponível em: https://jornal.example/noticia. Acesso em: 4 jun. 2025.'
    )
    expect(bold(d, 'noticia')).toEqual(['Jornal Fictício'])
  })

  it('página da internet', () => {
    const r = ref(
      { authors: [{ family: 'Observatório Fictício de IA', given: '', org: true }], title: 'Panorama 2025', link: 'https://obs.example', access_date: { y: 2026, m: 2, d: 1 }, pub_date: { y: 2025 } },
      'pagina_web'
    )
    expect(r.text).toBe(
      'OBSERVATÓRIO FICTÍCIO DE IA. Panorama 2025. [S. l.], 2025. Disponível em: https://obs.example. Acesso em: 1 fev. 2026.'
    )
  })

  it('vídeo: entrada pelo título e responsabilidade depois', () => {
    const r = ref(
      {
        title: 'Como a IA muda a geopolítica',
        authors: [{ family: 'Silva', given: 'Maria' }],
        publisher: 'Canal Fictício',
        pub_date: { y: 2023, m: 4, d: 12 },
        extent: '1 vídeo (12 min)',
        link: 'https://video.example/v',
        access_date: { y: 2024, m: 1, d: 3 }
      },
      'video'
    )
    expect(r.text).toBe(
      'COMO a IA muda a geopolítica. Maria Silva. [S. l.]: Canal Fictício, 12 abr. 2023. 1 vídeo (12 min). Disponível em: https://video.example/v. Acesso em: 3 jan. 2024.'
    )
  })

  it('datas incompletas continuam incompletas e não inventa dia', () => {
    const r = ref({ authors: [{ family: 'A', given: 'B' }], title: 'T', journal: 'J', pub_date: { y: 2024, d: 9 } }, 'artigo_impresso')
    expect(r.text).toBe('A, B. T. J, 2024.')
  })

  it('on-line sem link e sem data de acesso aponta as pendências', () => {
    const r = ref({ authors: [{ family: 'A', given: 'B' }], title: 'T', journal: 'J' }, 'artigo_online')
    expect(r.pending).toEqual(expect.arrayContaining(['pub_date', 'link']))
    expect(r.text).toBe('A, B. T. J, [s. d.].')
  })

  it('artigo com data completa usa só mês e ano', () => {
    const r = ref({ authors: [{ family: 'LeCun', given: 'Yann' }], title: 'Deep learning', journal: 'Nature', volume: '521', issue: '7553', pages: '436-444', pub_date: { y: 2015, m: 5, d: 28 } }, 'artigo_impresso')
    expect(r.text).toBe('LECUN, Yann. Deep learning. Nature, v. 521, n. 7553, p. 436-444, maio 2015.')
  })

  it('título terminado em interrogação não ganha ponto extra', () => {
    const r = ref({ authors: [{ family: 'A', given: 'B' }], title: 'Por que a IA importa?', journal: 'J', pub_date: { y: 2020 } }, 'artigo_impresso')
    expect(r.text).toBe('A, B. Por que a IA importa? J, 2020.')
  })
})

describe('citação autor-data', () => {
  it('um, dois e quatro ou mais autores', () => {
    expect(citeText({ authors: [{ family: 'Costa', given: 'Ana' }], pub_date: { y: 2026 } }, '4')).toBe('COSTA, 2026, p. 4')
    expect(citeText({ authors: [{ family: 'Lima', given: 'B' }, { family: 'Souza', given: 'C' }], pub_date: { y: 2026 } })).toBe('LIMA; SOUZA, 2026')
    expect(
      citeText({ authors: ['A', 'B', 'C', 'D'].map((f) => ({ family: f, given: 'X' })), pub_date: { y: 2020 } }, 'p. 3-4')
    ).toBe('A et al., 2020, p. 3-4')
  })
  it('entidade, sem autoria e sem data', () => {
    expect(citeText({ authors: [{ family: 'Brasil. Ministério da Ciência', given: '', org: true }], pub_date: { y: 2025 } })).toBe('BRASIL, 2025')
    expect(citeText({ title: 'Inteligência artificial hoje' })).toBe('INTELIGÊNCIA..., [s. d.]')
  })
})

describe('referência manual', () => {
  const calc = formatReference({ authors: [{ family: 'Costa', given: 'Ana' }], title: 'Livro', pub_date: { y: 2020 }, place: 'Recife', publisher: 'Ed.' }, 'livro')
  it('negrito com ** e sem pendências', () => {
    const m = manualReference('COSTA, Ana. **Livro**. Recife: Ed., 2020.', calc.text, calc)
    expect(m.segments).toEqual([{ t: 'COSTA, Ana. ' }, { t: 'Livro', b: true }, { t: '. Recife: Ed., 2020.' }])
    expect(m.manual).toBe(true)
    expect(m.pending).toEqual([])
    expect(m.stale).toBe(false)
  })
  it('avisa quando a calculada mudou depois', () => {
    expect(manualReference('X', 'texto antigo', calc).stale).toBe(true)
  })
  it('markup da calculada volta ao mesmo texto', () => {
    expect(manualReference(referenceMarkup(calc), calc.text, calc).segments).toEqual(calc.segments)
  })
})
