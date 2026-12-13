// Teste de capacidade: 100 PDFs, 1.500 trechos. Mede abertura, tabela, filtros, preparo da busca e busca no texto.
// Uso: npm run build && node scripts/desempenho.mjs [quantidade-de-pdfs]
import { _electron as electron } from 'playwright-core'
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'

const require = createRequire(import.meta.url)
const root = resolve(import.meta.dirname, '..')
const N = Number(process.argv[2] ?? 100)
const PAGES = 15
const EXCERPTS = 15
const outDir = join(root, 'out', 'screenshots')
mkdirSync(outDir, { recursive: true })
const userData = mkdtempSync(join(tmpdir(), 'minha-pesquisa-desempenho-'))
const pdfDir = join(userData, 'pdfs')
mkdirSync(pdfDir)

const WORDS =
  'estado poder capacidade tecnologia inteligência artificial governança soberania cooperação segurança economia dados política instituições inovação competição estratégia regulação mercado defesa pesquisa'.split(
    ' '
  )
const sentence = (seed) => {
  const w = []
  for (let i = 0; i < 14; i++) w.push(WORDS[(seed * 7 + i * 13) % WORDS.length])
  return w.join(' ')
}

const t0 = Date.now()
let totalBytes = 0
for (let k = 0; k < N; k++) {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.TimesRoman)
  for (let p = 0; p < PAGES; p++) {
    const page = pdf.addPage([595, 842])
    for (let l = 0; l < 38; l++) {
      const txt = l === 0 && p === 0 ? `Artigo de teste número ${k + 1}` : `${sentence(k * 1000 + p * 50 + l)} ${k}-${p}-${l}`
      page.drawText(txt, { x: 60, y: 780 - l * 19, size: 11, font })
    }
  }
  const bytes = await pdf.save()
  totalBytes += bytes.length
  writeFileSync(join(pdfDir, `artigo-${String(k + 1).padStart(3, '0')}.pdf`), bytes)
}
console.log(`• ${N} PDFs de ${PAGES} páginas gerados (${(totalBytes / 1e6).toFixed(1)} MB) em ${Date.now() - t0} ms`)

const env = { ...process.env, MP_USER_DATA: userData }
const app = await electron.launch({ executablePath: require('electron'), args: [root], env })
const win = await app.firstWindow()
await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {})
const errors = []
win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
const report = []
const profile = process.env.PERFIL ? await win.context().newCDPSession(win) : null
if (profile) await profile.send('Profiler.enable')
const measure = async (label, fn) => {
  if (profile) await profile.send('Profiler.start')
  const t = Date.now()
  const r = await fn()
  const ms = Date.now() - t
  if (profile) {
    const { profile: prof } = await profile.send('Profiler.stop')
    const self = new Map()
    const dt = prof.timeDeltas ?? []
    const byId = new Map(prof.nodes.map((n) => [n.id, n]))
    prof.samples.forEach((id, i) => {
      const n = byId.get(id)
      const key = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`
      self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0) / 1000)
    })
    const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
    console.log(`  perfil de “${label}”:\n` + top.map(([k, v]) => `    ${v.toFixed(0)} ms  ${k}`).join('\n'))
  }
  report.push([label, ms])
  const cdp = await win.context().newCDPSession(win)
  await cdp.send('HeapProfiler.collectGarbage')
  const heap = await cdp.send('Runtime.getHeapUsage')
  const dom = await cdp.send('Memory.getDOMCounters')
  await cdp.detach()
  const metrics = await app.evaluate(({ app }) => app.getAppMetrics().map((m) => `${m.type}:${Math.round(m.memory.workingSetSize / 1024)}`).join(' '))
  console.log(`    memória (MB): ${metrics} · heap JS ${Math.round(heap.usedSize / 1e6)} MB · elementos ${dom.nodes}`)
  console.log(`• ${label}: ${ms} ms`)
  return r
}

try {
  await win.waitForSelector('table.review')
  const projectId = await measure(`Cadastrar ${N} fontes com PDF e ${N * EXCERPTS} trechos`, () =>
    win.evaluate(
      async ({ N, EXCERPTS, pdfDir, sentences }) => {
        const api = window.api
        const p = await api.createProject('Teste de capacidade (100 PDFs)', false)
        const d = await api.getProjectData(p.id)
        const role = (r) => d.fields.find((f) => f.role === r)?.id
        const cats = d.categories.map((c) => c.id)
        for (let k = 0; k < N; k++) {
          const name = `artigo-${String(k + 1).padStart(3, '0')}.pdf`
          const { source, file } = await api.createSourceFromPdf(p.id, `${pdfDir}/${name}`, name)
          await api.setSourceValue(source.id, role('title'), `Artigo de teste número ${k + 1}`)
          await api.setSourceValue(source.id, role('authors'), [{ family: `Autor${k}`, given: 'Teste' }])
          await api.setSourceValue(source.id, role('pub_date'), { y: 2000 + (k % 26) })
          for (let e = 0; e < EXCERPTS; e++) {
            const ex = await api.createExcerpt({
              source_id: source.id,
              source_file_id: file.id,
              anchor: { rects: [{ p: 1 + (e % 15), x: 0.1, y: 0.1 + (e % 30) * 0.02, w: 0.7, h: 0.015 }], exact: sentences[(k + e) % sentences.length] },
              category_ids: e % 5 === 0 ? [cats[e % cats.length], cats[(e + 3) % cats.length]] : [cats[e % cats.length]],
              page_start: 1 + (e % 15),
              page_end: null,
              printed_page: null,
              text: `${sentences[(k + e) % sentences.length]} (${k}.${e})`,
              is_manual: false
            })
            await api.updateExcerpt(ex.id, { comment: `Comentário ${k}.${e} sobre ${sentences[e % sentences.length].slice(0, 40)}` })
          }
        }
        localStorage.setItem('minha-pesquisa:ultimo-projeto', p.id)
        return p.id
      },
      { N, EXCERPTS, pdfDir: pdfDir.replace(/\\/g, '/'), sentences: Array.from({ length: 40 }, (_, i) => sentence(i * 3)) }
    )
  )

  const dataMs = await win.evaluate(async (id) => {
    const t = performance.now()
    await window.api.getProjectData(id)
    return Math.round(performance.now() - t)
  }, projectId)
  report.push(['Ler todos os dados do projeto (banco → tela)', dataMs])
  console.log(`• Ler todos os dados do projeto: ${dataMs} ms`)

  await measure('Abrir o app no projeto e desenhar a tabela completa', async () => {
    await win.reload()
    await win.waitForFunction((n) => document.querySelectorAll('tbody.block').length >= n, N, { timeout: 120000 })
  })
  await win.screenshot({ path: join(outDir, '40-desempenho-tabela.png') })

  await measure('Rolar a tabela até o fim', async () => {
    await win.evaluate(async () => {
      const sc = document.querySelector('.table-scroll')
      for (let i = 0; i < 20; i++) {
        sc.scrollTop += sc.scrollHeight / 20
        await new Promise((r) => requestAnimationFrame(() => r()))
      }
    })
  })

  await measure('Busca nos registros (digitar “soberania”)', async () => {
    await win.locator('input[placeholder^="Buscar em títulos"]').fill('soberania')
    await win.waitForSelector('text=/Mostrando/')
  })
  await win.locator('input[placeholder^="Buscar em títulos"]').fill('')

  await measure('Trocar para Trechos por tema', async () => {
    await win.locator('.nav-item', { hasText: 'Trechos por tema' }).click()
    await win.waitForSelector('.theme-card')
  })
  await win.locator('.nav-item', { hasText: 'Revisão de literatura' }).click()
  await win.waitForSelector('tbody.block')

  await measure(`Abrir um PDF de ${PAGES} páginas no leitor`, async () => {
    await win.locator('tbody.block').nth(50).scrollIntoViewIfNeeded()
    await win.locator('tbody.block').nth(50).locator('.excerpt-cell').first().hover()
    await win.locator('tbody.block').nth(50).locator('.to-pdf').first().click()
    await win.waitForSelector('.pdf-page canvas:not(.pending)', { timeout: 60000 })
  })

  await win.locator('.topbar button', { hasText: 'Buscar nos PDFs' }).click()
  await measure(`Preparar a busca no texto dos ${N} PDFs (${N * PAGES} páginas)`, async () => {
    await win.locator('.index-note button', { hasText: 'Preparar todos agora' }).click()
    await win.waitForSelector('.index-note', { state: 'detached', timeout: 600000 })
  })
  await measure('Busca no texto integral (“governança soberania”)', async () => {
    await win.locator('input[aria-label="Palavras a procurar nos PDFs"]').fill('governança soberania')
    await win.waitForSelector('.hit-row')
  })
  const hitsText = await win.locator('.pdf-hits > p').first().innerText()
  console.log('  resultado:', hitsText)
  await win.screenshot({ path: join(outDir, '41-desempenho-busca.png') })

  const dbSize = statSync(join(userData, 'dados', 'minha-pesquisa.sqlite'), { throwIfNoEntry: false })?.size
  const mem = await app.evaluate(({ app }) => app.getAppMetrics().reduce((s, m) => s + m.memory.workingSetSize, 0))
  console.log(`• Banco de dados: ${dbSize ? (dbSize / 1e6).toFixed(1) + ' MB' : '(caminho diferente)'}; memória do app: ${(mem / 1024).toFixed(0)} MB`)
  report.push(['Memória total do app (MB)', Math.round(mem / 1024)])
  writeFileSync(join(root, 'out', 'desempenho.json'), JSON.stringify({ N, PAGES, EXCERPTS, report, errors }, null, 2))
} catch (err) {
  await win.screenshot({ path: join(outDir, 'desempenho-erro.png') }).catch(() => {})
  console.error('FALHOU:', err.message)
  process.exitCode = 1
} finally {
  await app.close().catch(() => {})
  rmSync(userData, { recursive: true, force: true })
}
if (errors.length) console.error('Erros no console:\n' + errors.slice(0, 10).join('\n'))
