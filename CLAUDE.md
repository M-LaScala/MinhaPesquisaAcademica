# MinhaPesquisaAcademica — Plataforma pessoal de pesquisa acadêmica

Nome provisório: **MinhaPesquisaAcademica** (nome definitivo ainda não definido — pendência em `docs/01-conhecimento-requisitos.md` §18).

App desktop (macOS como alvo, desenvolvido no Windows) para a pessoa usuária organizar a revisão de literatura: ler/destacar PDFs, trechos caem automaticamente numa tabela em blocos por artigo, análises por trecho, referência ABNT calculada, rascunhos e exportação.

Antes de qualquer trabalho, leia:
- `docs/01-conhecimento-requisitos.md` — requisitos condensados (fonte da verdade funcional; o documento original fica fora do repositório).
- `docs/02-analise-arquitetura.md` — stack, modelo de dados e plano de etapas.
- `docs/referencias/` — imagens de referência da tabela e do layout.

Regras que não podem ser quebradas:
- Nada da pesquisa de exemplo fixo no código: categorias, campos, cores, objetivos e status são configuração editável.
- Sem chat de IA; nenhuma função central depende de IA.
- Um destaque = uma linha da tabela = um item da visão por tema (mesmo registro). Dados da fonte nunca duplicados por trecho.
- Nunca apagar dados sem aviso; ocultar ≠ excluir; exclusões vão para a lixeira.
- Não inventar dados bibliográficos; mostrar pendências.
- Interface e textos em português do Brasil.

Como o código está organizado:
- `src/main/` — processo principal: `db.ts` (SQLite nativo do Node `node:sqlite`, migrações versionadas — nunca editar uma já publicada, só acrescentar), `repo.ts` (todas as regras de dados), `template.ts` (configuração inicial de projeto), `backup.ts`.
- `src/shared/types.ts` — tipos e o contrato da API (`ApiSpec` + `API_METHODS`). Método novo: adicionar nos dois e implementar em `repo.ts`.
- `src/preload/` — expõe `window.api` (IPC único canal `api`).
- `src/renderer/src/` — React. `store.ts` (zustand; edições otimistas via `persist`, que controla o indicador Salvando/Salvo/Erro), `views/ReviewView.tsx` (tabela em blocos: `<table>` com `rowSpan`), `views/SettingsView.tsx`, `components/`.
- Verificação: `npm run typecheck` e `npm run verificar` (Playwright dirigindo o Electron, dados temporários, screenshots em `out/screenshots`).
