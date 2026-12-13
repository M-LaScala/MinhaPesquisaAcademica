// Abre o app compilado com uma pasta de dados temporária, percorre os fluxos principais e salva screenshots.
// Uso: npm run build && node scripts/verificar.mjs [pasta-de-saida]
import { _electron as electron } from 'playwright-core'
import { createRequire } from 'node:module'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { gerarPdfTeste } from './pdf-teste.mjs'

const require = createRequire(import.meta.url)
const root = resolve(import.meta.dirname, '..')
const outDir = resolve(process.argv[2] ?? join(root, 'out', 'screenshots'))
mkdirSync(outDir, { recursive: true })
const userData = mkdtempSync(join(tmpdir(), 'minha-pesquisa-teste-'))
const pdfPath = await gerarPdfTeste(join(userData, 'artigo-ficticio.pdf'))
const exportDir = join(userData, 'exportacoes')
mkdirSync(exportDir)
const doiFixture = join(userData, 'doi.json')
writeFileSync(
  doiFixture,
  JSON.stringify({
    message: {
      type: 'journal-article',
      DOI: '10.9999/ficticio.2026.1',
      title: ['Inteligência artificial e poder estatal'],
      'container-title': ['Revista Fictícia de Relações Internacionais'],
      author: [{ given: 'Ana', family: 'Costa' }],
      volume: '13',
      pages: '45-67',
      issued: { 'date-parts': [[2026, 7]] }
    }
  })
)
const env = { ...process.env, MP_USER_DATA: userData, MP_TEST_PICK_PDF: pdfPath, MP_TEST_EXPORT_DIR: exportDir, MP_TEST_DOI_FIXTURE: doiFixture }

const errors = []
const app = await electron.launch({
  executablePath: process.env.MP_EXE ?? require('electron'),
  args: process.env.MP_EXE ? [] : [root],
  env
})
const win = await app.firstWindow()
win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
win.on('pageerror', (e) => errors.push(String(e)))
const shot = async (name) => win.screenshot({ path: join(outDir, `${name}.png`) })
const step = (msg) => console.log('•', msg)

try {
  await win.waitForSelector('table.review', { timeout: 15000 })
  step('Tabela de revisão abriu com o projeto de exemplo')
  await shot('01-revisao')

  // 1) Novo trecho manual no primeiro bloco
  await win.locator('tbody.block').first().getByRole('button', { name: 'Trecho' }).click()
  await win.getByRole('dialog').locator('textarea').fill('Trecho de teste inserido pelo verificador automático.')
  await win.getByRole('dialog').locator('input[type=number]').first().fill('3')
  await win.getByRole('button', { name: 'Adicionar trecho' }).click()
  await win.waitForSelector('text=Trecho de teste inserido')
  step('Novo trecho criou uma linha nova no mesmo bloco')

  // 2) Editar um comentário direto na tabela
  const firstBlock = win.locator('tbody.block').first()
  const rowsBefore = await firstBlock.locator('tr').count()
  const emptyComment = firstBlock.locator('td.sub-cell.filled .cell-text.empty').first()
  await emptyComment.click()
  await win.keyboard.type('Comentário escrito na tabela')
  await win.keyboard.press('Enter')
  await win.waitForSelector('text=Comentário escrito na tabela')
  await win.waitForSelector('.save-state.ok')
  step(`Comentário salvo (bloco com ${rowsBefore} linhas)`)
  await shot('02-revisao-editada')

  // 3) Recolher todas as categorias pelo painel de colunas
  await win.getByRole('button', { name: 'Colunas' }).click()
  await shot('03-painel-colunas')
  await win.getByRole('button', { name: 'Recolher todas' }).click()
  await win.keyboard.press('Escape')
  await win.locator('.view-title').click()
  await shot('04-categorias-recolhidas')
  await win.getByRole('button', { name: 'Colunas' }).click()
  await win.getByRole('button', { name: 'Expandir todas' }).click()
  await win.locator('.view-title').click()

  // 4) Biblioteca + ficha da fonte
  await win.getByRole('button', { name: 'Biblioteca' }).click()
  await win.waitForSelector('.list-table')
  await shot('05-biblioteca')
  await win.getByRole('button', { name: 'Ficha' }).first().click()
  await win.waitForSelector('.drawer')
  await shot('06-ficha-fonte')
  await win.getByRole('button', { name: 'Concluir' }).click()

  // 5) Configurações
  await win.getByRole('button', { name: 'Configurações' }).click()
  await win.waitForSelector('.settings-list')
  await shot('07-config-categorias')
  await win.getByRole('tab', { name: 'Campos' }).click()
  await shot('08-config-campos')
  await win.getByRole('tab', { name: 'Dados e backup' }).click()
  await win.waitForSelector('.info-list')
  await shot('09-config-dados')

  // 6) Excluir um trecho e restaurar pela lixeira
  await win.getByRole('button', { name: 'Revisão de literatura' }).click()
  await win.locator('.excerpt-text', { hasText: 'Trecho de teste inserido' }).click()
  await win.getByRole('button', { name: 'Excluir trecho' }).click()
  await win.getByRole('button', { name: 'Mover para a lixeira' }).click()
  await win.waitForSelector('text=Trecho de teste inserido', { state: 'detached' })
  await win.getByRole('button', { name: 'Configurações' }).click()
  await win.getByRole('tab', { name: 'Lixeira' }).click()
  await win.waitForSelector('text=Trecho de teste inserido')
  await shot('10-lixeira')
  await win.getByRole('button', { name: 'Restaurar' }).first().click()
  await win.getByRole('button', { name: 'Revisão de literatura' }).click()
  await win.waitForSelector('text=Trecho de teste inserido')
  step('Exclusão foi para a lixeira e a restauração trouxe o trecho de volta')

  // 7) Etapa 3 — referência ABNT, busca, filtros, exportação, DOI, trechos por tema
  const refCell = win.locator('tbody.block').first().locator('.ref-cell')
  await refCell.locator('strong', { hasText: 'Revista Fictícia de Relações Internacionais' }).waitFor()
  const refText = await refCell.locator('.ref-cell-text').innerText()
  if (!refText.startsWith('COSTA, Ana. Inteligência artificial e poder estatal. Revista Fictícia'))
    throw new Error('Referência inesperada: ' + refText)
  step('Referência ABNT calculada aparece na tabela, com o periódico em negrito')

  await win.getByLabel('Buscar na revisão').fill('semicondutores')
  await win.waitForSelector('text=Mostrando 1 de')
  if ((await win.locator('tbody.block').count()) !== 1) throw new Error('Busca deveria mostrar 1 fonte')
  await shot('18-busca')
  await win.getByRole('button', { name: 'Limpar filtros' }).click()
  await win.waitForFunction(() => document.querySelectorAll('tbody.block').length === 3)

  await win.getByRole('button', { name: /^Filtros/ }).click()
  const yn = win.locator('.filter-grid section', { hasText: 'Descreve papel da IA' })
  await yn.getByRole('button', { name: 'Sem resposta' }).click()
  await win.waitForFunction(() => document.querySelectorAll('tbody.block').length === 1)
  await win.waitForSelector('tbody.block >> text=Governança da IA no Sul Global')
  await yn.getByRole('button', { name: 'Não', exact: true }).click()
  await win.waitForSelector('tbody.block >> text=Autonomia tecnológica')
  if ((await win.locator('tbody.block').count()) !== 1) throw new Error('Filtro "Não" deveria mostrar 1 fonte')
  step('Filtro Sim/Não distingue "sem resposta" de "Não"')
  await yn.getByRole('button', { name: 'Todas' }).click()
  await win.locator('.filter-grid .chip.toggle', { hasText: 'Evidências' }).click()
  await win.waitForSelector('text=Mostrando 2 de')
  await shot('19-filtro-categoria')
  await win.locator('.view-title').click()

  await win.getByRole('button', { name: 'Exportar' }).click()
  await win.getByRole('button', { name: 'Exportar', exact: true }).last().click()
  await win.waitForSelector('text=Exportado:')
  await win.getByRole('button', { name: 'Exportar' }).click()
  await win.getByLabel(/CSV/).check()
  await win.getByLabel(/Projeto completo/).check()
  await win.getByRole('button', { name: 'Exportar', exact: true }).last().click()
  await win.waitForFunction(() => document.body.innerText.includes('.csv'))
  const ExcelJS = (await import('exceljs')).default
  const xlsxPath = join(exportDir, 'Exemplo — IA e equilíbrio de poder (dados fictícios) - revisão (filtrada).xlsx')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(xlsxPath)
  const ws = wb.worksheets[0]
  if (ws.getCell(1, 1).value !== 'Fonte') throw new Error('Cabeçalho do Excel inesperado')
  if (!Object.keys(ws._merges ?? {}).length) throw new Error('Excel sem células mescladas')
  const csv = readFileSync(join(exportDir, 'Exemplo — IA e equilíbrio de poder (dados fictícios) - revisão.csv'), 'utf8')
  if (!csv.includes('COSTA, Ana.') || csv.split('\r\n').length < 8) throw new Error('CSV incompleto')
  step('Exportou Excel (resultado filtrado, com mesclagem) e CSV (projeto completo)')
  await win.getByRole('button', { name: 'Limpar filtros' }).click()

  // Ficha: referência completa, pendências e importação pelo DOI sem sobrescrever o que foi digitado
  await win.locator('tbody.block').first().getByRole('button', { name: 'Ficha' }).click()
  await win.waitForSelector('.drawer .ref-box')
  await win.getByLabel('DOI para buscar').fill('10.9999/ficticio.2026.1')
  await win.getByRole('button', { name: 'Buscar dados pelo DOI' }).click()
  await win.waitForSelector('text=Dados encontrados pelo DOI')
  await shot('20-importar-doi')
  const volBox = win.locator('.import-table tr', { hasText: 'Volume' }).locator('input[type=checkbox]')
  if (await volBox.isChecked()) throw new Error('Volume digitado à mão não deveria vir marcado')
  await win.getByRole('button', { name: /Preencher 1 campo/ }).click()
  await win.waitForSelector('.drawer .tag.imported')
  await win.waitForSelector('.drawer .ref-text >> text=DOI: 10.9999/ficticio.2026.1')
  await shot('21-ficha-referencia')
  step('DOI preencheu só o campo vazio (marcado como importado); volume digitado foi preservado')
  await win.getByRole('button', { name: 'Concluir' }).click()

  // Trechos por tema: mesmo registro da tabela
  await win.getByRole('button', { name: 'Trechos por tema' }).click()
  await win.locator('.theme-item', { hasText: 'Evidências' }).click()
  await win.waitForFunction(() => document.querySelectorAll('.theme-card').length === 2)
  const card = win.locator('.theme-card', { hasText: 'infraestrutura de dados' })
  await card.locator('.cell-text').first().click()
  await win.keyboard.press('Control+A')
  await win.keyboard.type('Comentário feito na visão por tema')
  await win.keyboard.press('Enter')
  await win.waitForSelector('.save-state.ok')
  await shot('22-trechos-por-tema')
  await win.getByRole('button', { name: 'Revisão de literatura' }).click()
  await win.waitForSelector('table.review >> text=Comentário feito na visão por tema')
  step('Comentário editado na visão por tema aparece na tabela (mesmo registro)')

  await win.getByRole('button', { name: 'Configurações' }).click()
  await win.getByRole('tab', { name: 'Menus e objetivos' }).click()
  await win.waitForSelector('select.ref-model')
  await shot('23-config-tipos')

  // 8) Leitor de PDF: nova fonte a partir de PDF, destaque por categoria vira linha na tabela
  await win.getByRole('button', { name: 'Biblioteca' }).click()
  await win.getByRole('button', { name: 'Nova fonte a partir de PDF' }).click()
  await win.waitForSelector('.drawer .file-box')
  await win.getByRole('button', { name: 'Abrir para leitura' }).click()
  const span = win.locator('.pdf-page[data-page="1"] .textLayer span', { hasText: 'multiplicador de capacidades' })
  await span.waitFor({ timeout: 15000 })
  await win.waitForTimeout(300)
  step('PDF abriu no leitor com camada de texto selecionável')
  await shot('11-leitor')

  const dragOver = async (loc) => {
    const b = await loc.boundingBox()
    await win.mouse.move(b.x + 2, b.y + b.height / 2)
    await win.mouse.down()
    await win.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 })
    await win.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 4 })
    await win.mouse.up()
  }
  await dragOver(span)
  await win.waitForSelector('.sel-toolbar')
  await shot('12-barra-categorias')
  await win.locator('.sel-cat', { hasText: 'Conceitos' }).click()
  await win.locator('.reader-side .quote', { hasText: 'Nesse sentido, a IA' }).waitFor()
  await win.waitForSelector('.pdf-page[data-page="1"] .hl-light')
  step('Seleção + categoria criou o destaque no PDF e a linha na tabela ao lado')
  await win.waitForTimeout(700)
  await shot('13-destaque-e-tabela')

  // Clique no destaque abre as opções
  const hl = win.locator('.pdf-page[data-page="1"] .hl-light').first()
  const hb = await hl.boundingBox()
  await win.mouse.click(hb.x + hb.width / 2, hb.y + hb.height / 2)
  await win.waitForSelector('.hl-popover')
  await shot('14-popover-destaque')
  await win.keyboard.press('Escape')

  // Destaque comum (sem ir para a tabela) numa cor escura
  const span2 = win.locator('.pdf-page[data-page="2"] .textLayer span', { hasText: 'Estados Unidos' })
  await span2.scrollIntoViewIfNeeded()
  await span2.waitFor()
  const rowsInTable = await win.locator('.reader-side tr[data-excerpt]').count()
  await dragOver(span2)
  await win.waitForSelector('.sel-toolbar')
  await win.getByRole('button', { name: /Só destacar/ }).click()
  await win.getByRole('button', { name: 'Destacar com Azul', exact: true }).click()
  await win.waitForSelector('.pdf-page[data-page="2"] .hl-col')
  if ((await win.locator('.reader-side tr[data-excerpt]').count()) !== rowsInTable) throw new Error('Destaque comum criou linha na tabela')
  step('Destaque comum em cor escura não criou linha (texto fica branco sobre a cor)')
  await shot('15-destaque-comum-escuro')

  // Página sem texto: marcar área e digitar o trecho
  const p4 = win.locator('.pdf-page[data-page="4"]')
  await p4.scrollIntoViewIfNeeded()
  await win.waitForSelector('.pdf-page[data-page="4"] .page-notext')
  await win.getByRole('button', { name: /Marcar área/ }).click()
  const b4 = await p4.boundingBox()
  await win.mouse.move(b4.x + b4.width * 0.1, b4.y + b4.height * 0.08)
  await win.mouse.down()
  await win.mouse.move(b4.x + b4.width * 0.8, b4.y + b4.height * 0.3, { steps: 6 })
  await win.mouse.up()
  await win.waitForSelector('.sel-toolbar')
  await win.locator('.sel-cat', { hasText: 'Evidências' }).click()
  await win.getByRole('dialog').locator('textarea').fill('Trecho digitado a partir da área marcada.')
  await win.getByRole('button', { name: 'Adicionar trecho' }).click()
  await win.locator('.reader-side .quote', { hasText: 'área marcada' }).waitFor()
  await win.waitForSelector('.pdf-page[data-page="4"] .hl-area')
  step('Área marcada em página sem texto virou trecho manual ligado ao PDF')
  await shot('16-area-marcada')
  await win.getByRole('button', { name: /Marcar área/ }).click()

  // Da tabela para a passagem no PDF
  await win.getByRole('button', { name: 'Revisão de literatura' }).click()
  const cell = win.locator('.excerpt-cell', { hasText: 'Nesse sentido, a IA' })
  await cell.scrollIntoViewIfNeeded()
  await cell.hover()
  await cell.locator('.to-pdf').click()
  await win.waitForSelector('.pdf-page[data-page="1"] .hl-flash', { timeout: 10000 })
  step('Botão PDF na tabela abriu o leitor na passagem certa')
  await shot('17-volta-ao-pdf')

  // 10) Etapa 4 — rascunhos, inserir trecho com origem, Word/PDF, versões, layouts
  await win.getByRole('button', { name: 'Rascunhos' }).click()
  await win.getByRole('button', { name: 'Criar rascunho' }).click()
  const doc = win.locator('.draft-doc')
  await doc.waitFor()
  await doc.click()
  await win.keyboard.type('Introdução')
  await win.locator('select[aria-label="Estilo do parágrafo"]').selectOption('h1')
  await win.keyboard.press('End')
  await win.keyboard.press('Enter')
  await win.keyboard.type('A literatura recente mostra que ')
  await win.getByRole('button', { name: 'Negrito', exact: true }).click()
  await win.keyboard.type('a IA amplia capacidades')
  await win.getByRole('button', { name: 'Negrito', exact: true }).click()
  await win.keyboard.type(', como aponta o trecho: ')
  const picker = win.locator('.excerpt-picker')
  await picker.locator('input').fill('Nesse sentido')
  await picker.locator('.picker-item').first().getByRole('button', { name: 'Citação literal' }).click()
  await doc.locator('.cit-literal').waitFor()
  const citText = await doc.locator('.cit-literal').first().innerText()
  if (!/“Nesse sentido, a IA[\s\S]*\(\[S\. a\.\], \[s\. d\.\], p\. 1\)/.test(citText)) throw new Error('Citação inserida sem origem: ' + citText)
  await win.locator('select[aria-label="Espaçamento entre linhas"]').selectOption('2')
  await win.getByRole('button', { name: 'Inserir tabela' }).click()
  await win.keyboard.type('Autor')
  await win.getByRole('button', { name: 'Coluna à direita' }).click()
  await win.waitForSelector('.save-state.ok', { timeout: 10000 })
  step(`Rascunho com título, negrito, tabela e citação literal com origem: ${citText.slice(-22)}`)
  await shot('24-rascunho')

  await win.getByRole('button', { name: 'Word', exact: true }).click()
  await win.waitForTimeout(800)
  const AdmZip = require('adm-zip')
  const docxXml = new AdmZip(join(exportDir, 'Anotações preliminares.docx')).readAsText('word/document.xml')
  if (!docxXml.includes('Nesse sentido, a IA') || !docxXml.includes('<w:b/>') || !docxXml.includes('<w:tbl>'))
    throw new Error('Word exportado sem o conteúdo esperado')
  await win.getByRole('button', { name: 'PDF', exact: true }).click()
  await win.waitForTimeout(1500)
  const pdfOut = readFileSync(join(exportDir, 'Anotações preliminares.pdf'))
  if (pdfOut.subarray(0, 4).toString() !== '%PDF' || pdfOut.length < 2000) throw new Error('PDF exportado inválido')
  step('Exportou o rascunho para Word (texto, negrito, tabela) e PDF')

  // Layout com 3 áreas: rascunho + leitor + tabela; o texto do rascunho não se perde
  await win.getByRole('button', { name: 'Layout' }).click()
  await win.getByRole('menuitemradio', { name: '3 colunas' }).click()
  await win.locator('.ws-panel[data-panel="p3"] select.ws-area').selectOption('review')
  await win.locator('.ws-panel[data-panel="p2"]').getByRole('button', { name: /Continuar leitura|Abrir/ }).first().click()
  await win.locator('.ws-panel[data-panel="p2"] .pdf-page[data-page="1"] canvas').waitFor()
  await win.locator('.ws-panel[data-panel="p3"] table.review').waitFor()
  await win.locator('.ws-panel[data-panel="p1"] .cit-literal').waitFor()
  step('Layout de 3 colunas: rascunho, PDF e tabela lado a lado, sem perder o texto')
  await win.waitForTimeout(500)
  await shot('25-tres-areas')

  const cell2 = win.locator('.ws-panel[data-panel="p3"] .excerpt-cell', { hasText: 'Nesse sentido, a IA' })
  await cell2.scrollIntoViewIfNeeded()
  await cell2.hover()
  await cell2.locator('.to-pdf').click()
  await win.waitForSelector('.ws-panel[data-panel="p2"] .hl-flash', { timeout: 10000 })
  if ((await win.locator('.ws-panel[data-panel="p3"] table.review').count()) !== 1) throw new Error('A tabela saiu da tela ao abrir o PDF')
  step('Botão PDF na tabela abriu a passagem no painel de leitura, mantendo a tabela')

  await win.locator('.ws-panel[data-panel="p1"]').getByRole('button', { name: 'Maximizar esta área' }).click()
  await win.waitForSelector('.ws-panel[data-panel="p2"].hidden', { state: 'attached' })
  await win.locator('.ws-panel[data-panel="p1"]').getByRole('button', { name: 'Restaurar layout' }).click()
  await win.getByRole('button', { name: 'Layout' }).click()
  await win.getByRole('menuitemradio', { name: '1 grande à esquerda + 2 empilhadas' }).click()
  await win.locator('.ws-panel[data-panel="p1"] .cit-literal').waitFor()
  await win.waitForTimeout(500)
  await shot('26-layout-grande-esquerda')
  await win.getByRole('button', { name: 'Layout' }).click()
  await win.getByRole('menuitemradio', { name: '1 área' }).click()
  await win.locator('.ws-panel[data-panel="p1"] .cit-literal').waitFor()
  step('Maximizar/restaurar e trocar de layout mantiveram o rascunho')

  // A origem muda depois da inserção: o texto inserido fica congelado e aparece o aviso (verificado após reabrir)
  const citedId = await doc.locator('.cit-literal').first().getAttribute('data-excerpt-id')
  await win.evaluate((id) => window.api.updateExcerpt(id, { text_corrected: 'Nesse sentido, a IA (transcrição corrigida)' }), citedId)
  await win.getByRole('button', { name: 'Revisão de literatura' }).click()
  await win.waitForSelector('table.review')

  // 11) Etapa 5 — OCR, várias categorias, busca no PDF e nos PDFs, referência manual
  await win.getByRole('button', { name: 'Leitura' }).click()
  const vis = win.locator('.ws-panel:not(.hidden)')
  await vis.locator('.pdf-page[data-page="1"] canvas').waitFor()
  await vis.getByLabel('Página', { exact: true }).fill('5')
  await vis.getByLabel('Página', { exact: true }).press('Enter')
  const p5 = vis.locator('.pdf-page[data-page="5"]')
  await p5.locator('.page-notext').waitFor({ timeout: 15000 })
  await p5.getByRole('button', { name: 'Reconhecer texto (OCR)' }).click()
  await p5.locator('.ocr-line').first().waitFor({ timeout: 90000 })
  const ocrText = (await p5.locator('.ocr-layer').innerText()).replace(/\s+/g, ' ')
  if (!/soberania digital/i.test(ocrText) || !/cooperação/i.test(ocrText)) throw new Error('OCR não reconheceu o texto: ' + ocrText)
  step(`OCR reconheceu a página digitalizada: “${ocrText.trim().slice(0, 60)}…”`)
  await win.waitForTimeout(400)
  await shot('28-ocr')

  const ocrLine = p5.locator('.ocr-line', { hasText: 'soberania' })
  await ocrLine.scrollIntoViewIfNeeded()
  await dragOver(ocrLine)
  await win.waitForSelector('.sel-toolbar')
  await win.getByRole('button', { name: 'Várias categorias…' }).click()
  await win.locator('.sel-cat', { hasText: 'Argumento central' }).click()
  await win.locator('.sel-cat', { hasText: 'Gaps, limitações e debates' }).click()
  await shot('29-varias-categorias')
  await win.locator('.sel-toolbar').getByRole('button', { name: 'Enviar' }).click()
  await vis.locator('.reader-side .quote', { hasText: /soberania digital/i }).first().waitFor()
  const ocrRow = vis.locator('.reader-side tr', { has: win.locator('.quote', { hasText: /soberania digital/i }) })
  await ocrRow.locator('.badge', { hasText: 'OCR' }).first().waitFor()
  const filled = await ocrRow.locator('.excerpt-cell').count()
  if (filled !== 2) throw new Error(`Trecho em 2 categorias deveria aparecer em 2 colunas da mesma linha (veio ${filled})`)
  if ((await vis.locator('.reader-side .quote', { hasText: /soberania digital/i }).count()) !== 2) throw new Error('Linha duplicada')
  step('Seleção no texto do OCR virou um trecho em 2 categorias: uma linha, dois conjuntos, marcado como OCR')

  // Busca dentro do PDF aberto
  await vis.locator('.reader-toolbar').getByRole('button', { name: 'Buscar' }).click()
  await vis.getByLabel('Buscar neste PDF').fill('multiplicador')
  await vis.locator('.find-count', { hasText: /página 1 · 1 de 1/ }).waitFor()
  await vis.locator('.pdf-page[data-page="1"] .find-hit').first().waitFor()
  step('Busca dentro do PDF achou a palavra e realçou na página')
  await shot('30-busca-no-pdf')
  await vis.getByLabel('Fechar busca').click()

  // Busca no texto de todos os PDFs (separada da busca nos registros)
  await win.getByRole('button', { name: 'Buscar nos PDFs' }).click()
  await win.getByLabel('Palavras a procurar nos PDFs').fill('soberania')
  const hit = win.locator('.hit-row', { hasText: 'p. 5' })
  await hit.waitFor()
  await hit.locator('.badge', { hasText: 'OCR' }).waitFor()
  await shot('31-busca-nos-pdfs')
  await hit.click()
  await vis.locator('.pdf-page[data-page="5"] .ocr-line.find-hit').first().waitFor()
  step('Busca nos PDFs achou a página reconhecida por OCR e abriu o leitor nela, com o termo realçado')

  // Referência manual alternativa
  await win.getByRole('button', { name: 'Revisão de literatura' }).click()
  await win.locator('tbody.block').first().getByRole('button', { name: 'Ficha' }).click()
  await win.locator('.drawer .ref-box').getByRole('button', { name: 'Escrever à mão' }).click()
  await win.getByLabel('Referência escrita à mão').fill('COSTA, Ana. **Título escrito à mão**. Recife: Editora Teste, 2026.')
  await win.getByRole('button', { name: 'Salvar referência manual' }).click()
  await win.locator('.drawer .ref-text strong', { hasText: 'Título escrito à mão' }).waitFor()
  await win.locator('.drawer .manual-tag').waitFor()
  const fTitle = win
    .locator('.drawer .form-field')
    .filter({ has: win.locator('.form-label', { hasText: /^Título(?! do)/ }) })
    .locator('input, textarea')
    .first()
  await fTitle.fill('Inteligência artificial e poder estatal (título revisto)')
  await fTitle.press('Tab')
  await win.locator('.drawer .ref-stale').waitFor()
  if (!(await win.locator('.drawer .ref-text strong', { hasText: 'Título escrito à mão' }).first().isVisible()))
    throw new Error('A referência manual foi trocada sem aviso')
  await shot('32-referencia-manual')
  await win.getByRole('button', { name: 'Concluir' }).click()
  await win.locator('tbody.block').first().locator('.ref-cell .badge', { hasText: 'manual' }).waitFor()
  step('Referência manual usada na tabela (marcada como manual); mudança nos dados mostrou aviso sem trocar sozinha')

  // 9) Persistência: fechar e reabrir
  await app.close()
  const app2 = await electron.launch({
    // MP_EXE: testa o app já empacotado (ex.: dist/win-unpacked/Minha Pesquisa.exe).
    executablePath: process.env.MP_EXE ?? require('electron'),
    args: process.env.MP_EXE ? [] : [root],
    env
  })
  const win2 = await app2.firstWindow()
  await win2.waitForSelector('table.review')
  await win2.waitForSelector('text=Comentário escrito na tabela')
  await win2.waitForSelector('text=Trecho de teste inserido')
  await win2.waitForSelector('text=Nesse sentido, a IA')
  step('Depois de fechar e reabrir, o comentário e o trecho continuam lá')
  await win2.getByRole('button', { name: 'Rascunhos' }).click()
  const doc2 = win2.locator('.draft-doc')
  await doc2.locator('text=A literatura recente mostra').waitFor()
  await doc2.locator('.cit-origin.warn').waitFor()
  if ((await doc2.locator('.cit-literal').first().innerText()).includes('corrigida')) throw new Error('O texto inserido mudou sozinho')
  await doc2.locator('.cit-origin.warn').click()
  await win2.screenshot({ path: join(outDir, '27-origem-mudou.png') })
  await win2.getByRole('button', { name: 'Atualizar para o texto atual' }).click()
  await doc2.locator('.cit-literal', { hasText: 'transcrição corrigida' }).waitFor()
  if ((await doc2.locator('.cit-origin.warn').count()) !== 0) throw new Error('Aviso continuou depois de atualizar')
  step('Rascunho reabriu igual; origem alterada mostrou ⚠ e só atualizou quando pedido')
  await win2.waitForSelector('.save-state.ok', { timeout: 10000 })
  await app2.close()
} catch (err) {
  await shot('erro').catch(() => {})
  console.error('FALHOU:', err.message)
  process.exitCode = 1
  await app.close().catch(() => {})
} finally {
  rmSync(userData, { recursive: true, force: true })
}

if (errors.length) {
  console.error('Erros no console da interface:\n' + errors.join('\n'))
  process.exitCode = 1
} else {
  console.log('Sem erros no console. Screenshots em', outDir)
}
