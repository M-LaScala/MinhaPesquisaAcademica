import { resolve } from 'node:path'
import { cpSync, existsSync } from 'node:fs'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

/** No modo dev, o recarregamento automático do React precisa de script inline e websocket. */
function devCsp(): Plugin {
  return {
    name: 'dev-csp',
    apply: 'serve',
    transformIndexHtml: (html) =>
      html
        .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
        .replace("connect-src 'self'", "connect-src 'self' ws: http://localhost:*")
  }
}

/** Copia fontes padrão, mapas de caracteres e decodificadores do pdf.js para a pasta pública do renderer. */
function pdfjsAssets(): Plugin {
  return {
    name: 'pdfjs-assets',
    buildStart() {
      for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
        const from = resolve('node_modules/pdfjs-dist', dir)
        const to = resolve('src/renderer/public/pdfjs', dir)
        if (existsSync(from) && !existsSync(to)) cpSync(from, to, { recursive: true })
      }
    }
  }
}

export default defineConfig({
  main: {
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  preload: {
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  renderer: {
    resolve: { alias: { '@shared': resolve('src/shared'), '@': resolve('src/renderer/src') } },
    plugins: [react(), devCsp(), pdfjsAssets()]
  }
})
