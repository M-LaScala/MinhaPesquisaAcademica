// Abre o app compilado com uma pasta de dados temporária, percorre os fluxos principais e salva screenshots.
// Uso: npm run build && node scripts/verificar.mjs [pasta-de-saida]
import { _electron as electron } from 'playwright-core'
import { createRequire } from 'node:module'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const require = createRequire(import.meta.url)
const root = resolve(import.meta.dirname, '..')
const outDir = resolve(process.argv[2] ?? join(root, 'out', 'screenshots'))
mkdirSync(outDir, { recursive: true })
const userData = mkdtempSync(join(tmpdir(), 'minha-pesquisa-teste-'))

const errors = []
const app = await electron.launch({
  executablePath: require('electron'),
  args: [root],
  env: { ...process.env, MP_USER_DATA: userData }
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

  // 7) Persistência: fechar e reabrir
  await app.close()
  const app2 = await electron.launch({
    executablePath: require('electron'),
    args: [root],
    env: { ...process.env, MP_USER_DATA: userData }
  })
  const win2 = await app2.firstWindow()
  await win2.waitForSelector('table.review')
  await win2.waitForSelector('text=Comentário escrito na tabela')
  await win2.waitForSelector('text=Trecho de teste inserido')
  step('Depois de fechar e reabrir, o comentário e o trecho continuam lá')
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
