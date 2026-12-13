// Gera build/icon.png (1024×1024) a partir de build/icon.svg. Uso: npx electron scripts/gerar-icone.cjs
// O electron-builder converte o PNG em .icns (Mac) e .ico (Windows).
const { app, BrowserWindow } = require('electron')
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

app.whenReady().then(async () => {
  const svg = readFileSync(join(__dirname, '..', 'build', 'icon.svg'), 'utf8')
  const win = new BrowserWindow({ show: false })
  await win.loadURL('data:text/html,<canvas width=1024 height=1024></canvas>')
  const dataUrl = await win.webContents.executeJavaScript(`new Promise((ok, fail) => {
    const img = new Image()
    img.onload = () => { const c = document.querySelector('canvas'); c.getContext('2d').drawImage(img, 0, 0, 1024, 1024); ok(c.toDataURL('image/png')) }
    img.onerror = fail
    img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(svg).toString('base64'))}
  })`)
  writeFileSync(join(__dirname, '..', 'build', 'icon.png'), Buffer.from(dataUrl.split(',')[1], 'base64'))
  console.log('build/icon.png gerado')
  app.quit()
})
