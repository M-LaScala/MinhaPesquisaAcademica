# Minha Pesquisa

Plataforma pessoal de pesquisa acadêmica (app desktop para macOS, desenvolvido também no Windows).
Requisitos em `docs/01-conhecimento-requisitos.md`; arquitetura em `docs/02-analise-arquitetura.md`.

## Como rodar

Requer Node.js 22 ou mais recente e **npm 11.21 ou mais recente** (`npm install -g npm@11`; o npm 12 exige Node 24.15+).
Versões antigas do npm (ex.: 11.6) tiram entradas do `package-lock.json`, e aí o build dos instaladores no GitHub falha no `npm ci`.

```bash
npm install          # uma vez
npm run dev          # abre o app em modo desenvolvimento (recarrega ao salvar)
npm run build        # compila para a pasta out/
npm start            # abre a versão compilada
npm test             # testes do formatador ABNT, citação e Crossref
npm run verificar    # compila, percorre os fluxos principais com dados temporários e salva screenshots em out/screenshots
npm run desempenho   # teste de capacidade: 100 PDFs de 15 páginas e 1.500 trechos (resultado em out/desempenho.json)
npm run dist:win     # gera o instalador do Windows em dist/
npm run dist:mac     # gera o .dmg (precisa ser executado num Mac; no GitHub Actions isso é automático)
```

Instaladores para quem não é técnico (Mac e Windows), como publicar uma versão e o que muda com certificados:
`docs/03-instalacao.md`.

Na primeira abertura é criado o projeto "Exemplo — IA e equilíbrio de poder (dados fictícios)".

## Onde ficam os dados

Pasta de dados do app (`~/Library/Application Support/Minha Pesquisa/dados` no Mac,
`%APPDATA%\Minha Pesquisa\dados` no Windows): banco `minha-pesquisa.sqlite`, pasta `arquivos/` e
`backups-automaticos/` (1 por dia, os 10 últimos). Backup manual e restauração em Configurações → Dados e backup.

## Estado

- [x] Etapa 0 — esqueleto, banco com migrações, salvamento com indicador, lixeira, backup/restauração
- [x] Etapa 1 — projetos, biblioteca, ficha da fonte, campos editáveis, tabela em blocos, categorias com 5 colunas
- [x] Etapa 2 — leitor de PDF (pdf.js), destaques por categoria que viram linhas na tabela, destaque comum, marcar área em PDF digitalizado, tabela ao lado, voltar do trecho para o PDF, retomar leitura
- [x] Etapa 3 — referência ABNT calculada (9 tipos, com pendências e testes), busca por DOI (Crossref), busca e filtros na tabela, trechos por tema, exportação Excel/CSV
- [x] Etapa 4 — rascunhos (editor com formatação, tabelas, versões), trechos inseridos com origem, exportação Word/PDF, até 3 painéis com 5 layouts
- [x] Etapa 5 — OCR de páginas digitalizadas (sem internet), trecho em várias categorias direto da barra de seleção, busca dentro do PDF e no texto integral de todos os PDFs, referência manual alternativa, teste de capacidade com 100 PDFs
