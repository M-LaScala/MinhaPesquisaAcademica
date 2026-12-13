# Análise técnica e arquitetura recomendada

> Complementa `01-conhecimento-requisitos.md`. Aqui ficam as **decisões técnicas** (o "como"); lá ficam os requisitos (o "o quê").
> Status: recomendação inicial, 12/12/2026. Etapas 0 e 1 implementadas — ver §8 (decisões tomadas na implementação).

## 1. Precisa de backend?

**Precisa de uma camada de dados, mas não de um servidor na nuvem.**

O que o app faz exige coisas que um front-end puro no navegador faz mal: guardar ~100 PDFs (centenas de MB), um banco relacional com muitos vínculos (fonte ↔ trecho ↔ categoria ↔ rascunho), backup restaurável, exportar arquivos e buscar metadados de DOI.

| Opção | Como seria | Veredito |
|---|---|---|
| **A. Só front-end no navegador** (dados no IndexedDB/OPFS) | Site estático; tudo fica no armazenamento do Safari/Chrome | ❌ **Não recomendado.** O navegador pode limpar dados de sites (o Safari é agressivo nisso), os PDFs ficam "presos" no navegador, backup e exportação ficam frágeis. Perder a pesquisa é o pior cenário possível. |
| **B. Web app com servidor** (front + API + banco + armazenamento de arquivos na nuvem) | Hospedagem, login, banco gerenciado, S3 para PDFs | ⚠️ **Exagero para 1 usuária.** Custo mensal, login, segurança dos PDFs, depende de internet, mais coisas para manter. Só faria sentido se no futuro houver colaboração ou uso em vários dispositivos. |
| **C. App desktop local** (interface web + "backend local" no mesmo app) | Um `.app` instalado no Mac; dados num banco SQLite e numa pasta de PDFs no próprio computador | ✅ **Recomendado.** Sem servidor, sem mensalidade, funciona offline, privado por padrão (os documentos nunca saem do Mac), backup é copiar uma pasta/arquivo `.zip`. |

Na opção C, o "backend" existe, mas roda **dentro do próprio app** (processo principal do Electron): ele acessa o SQLite, a pasta de PDFs, gera exportações e chama as APIs de metadados (Crossref etc.).

## 2. Stack recomendada

| Camada | Escolha | Por quê |
|---|---|---|
| Casca desktop | **Electron** + `electron-builder` | Mesmo motor (Chromium) no Windows (onde desenvolvemos) e no Mac (onde ela usa) → o que funciona aqui funciona lá. Tudo em TypeScript. Tamanho do app (~150 MB) não importa para uso pessoal. *Alternativa:* Tauri (app menor, mas usa WebKit no Mac e Chromium/WebView2 no Windows, exige Rust e aumenta o risco de diferenças de renderização no leitor de PDF). |
| Interface | **React + TypeScript + Vite** | Ecossistema mais rico para os componentes que precisamos. |
| Banco | **SQLite** via `better-sqlite3` (no processo principal) + migrações versionadas | Relacional, transacional, um arquivo só, rápido para milhares de trechos. Fácil de fazer snapshot para backup. |
| Arquivos | Pasta da biblioteca: `PDFs/` com nome = hash do arquivo | Hash detecta duplicatas; renomear a fonte não quebra o caminho. |
| Leitor de PDF | **pdf.js (`pdfjs-dist`)** + camada própria de destaques | Controle total sobre seleção, barra de categorias, cores com opacidade, âncoras. Bibliotecas prontas de highlight são limitadas para multi-categoria e correção de transcrição. |
| Tabela de revisão | **TanStack Table + TanStack Virtual**, renderização por **bloco de artigo** | Ver §4. *Alternativa a avaliar no protótipo:* AG Grid Community (tem grupos de colunas, pinagem, redimensionar, row spanning). |
| Painéis | `react-resizable-panels` (ou `dockview`) | Divisórias ajustáveis, maximizar e restaurar; os 5 presets de layout viram configurações salvas. |
| Editor de rascunho | **TipTap** (ProseMirror) | Fontes, tamanhos, espaçamento, alinhamento, cores, tabela, desfazer/refazer; permite um nó customizado "trecho citado" com vínculo à origem. |
| Estado entre painéis | Zustand + TanStack Query, com invalidação por evento vindo do processo principal | Destaque no PDF aparece na tabela ao lado na hora; editar comentário na tabela atualiza o leitor. |
| Exportar .docx | `docx` (npm) | Converte o JSON do TipTap em Word com formatação, tabelas e marcações de origem. |
| Exportar PDF | `webContents.printToPDF` do Electron | Nativo, sem dependência extra. |
| Exportar Excel | **ExcelJS** | Suporta células mescladas, cores de fundo e cabeçalho em 2 níveis → reproduz a planilha dela. |
| Metadados | Crossref (DOI), OpenAlex, Open Library / Google Books (ISBN), DOI extraído do texto/metadados do PDF | APIs públicas e gratuitas, chamadas do processo principal (sem problema de CORS). |
| OCR (etapa final) | `tesseract.js` com idioma `por`+`eng` (multiplataforma); depois, opcional, Apple Vision no Mac | Gera camada de texto para PDFs escaneados. |
| Testes | Vitest (lógica, formatador ABNT), Playwright (fluxos do checklist de aceitação) | O checklist do §16 dos requisitos vira teste automatizado. |

## 3. Modelo de dados (esboço)

```
projects(id, name, settings_json, created_at, deleted_at)

field_defs(id, project_id, level['source'|'excerpt'], name, type['text'|'longtext'|'select'|'yesno'|'date'|'number'|'url'|'authors'],
           options_json, role NULL,     -- role = função interna fixa (ex.: 'title','authors','journal'); o nome visível pode mudar
           position, hidden, paired_with NULL, deleted_at)
source_types(id, project_id, name, formatter_key)   -- formatter_key liga ao modelo ABNT

sources(id, project_id, source_type_id, read_status_id, doi, link, accessed_at_text, manual_reference NULL,
        page_offset NULL,                -- página do arquivo → página impressa
        discard_reason NULL, last_read_page, created_at, deleted_at)
source_authors(source_id, position, given, family, is_org, org_name)
source_values(source_id, field_def_id, value_json, origin['manual'|'doi'|'pdf'], updated_at)
source_files(id, source_id, path, sha256, page_count, has_text_layer, version_label, created_at)

categories(id, project_id, name, color_id, position, hidden, deleted_at)
colors(id, project_id, name, hex, opacity)          -- paleta inicial de 20 cores
objectives(id, project_id, name, position, deleted_at)
read_statuses(id, project_id, name, position)

excerpts(id, source_id, source_file_id NULL,        -- NULL = trecho manual
         page_start, page_end, printed_page_label,
         sort_key,                                  -- (página, y, x) → ordem do artigo
         anchor_json,                               -- retângulos por página + quote (texto exato, prefixo, sufixo)
         text_extracted, text_corrected NULL, is_manual,
         comment, synthesis, cross_note, objective_id NULL,
         created_at, updated_at, deleted_at)
excerpt_categories(excerpt_id, category_id, is_primary)
excerpt_values(excerpt_id, field_def_id, value_json)          -- campos extras de nível trecho
excerpt_links(from_excerpt_id, to_excerpt_id NULL, to_source_id NULL)   -- vínculos na nota entre fontes

highlights(id, source_file_id, excerpt_id NULL, color_id NULL, anchor_json, kind['plain'|'linked'], deleted_at)

drafts(id, project_id, name, content_json, updated_at, deleted_at)
draft_versions(id, draft_id, content_json, created_at)
draft_citations(draft_id, node_id, excerpt_id, snapshot_text, kind['literal'|'sintese'|'comentario'])
```

Princípios:
- **IDs estáveis** (UUID). Nomes visíveis nunca são chave.
- **Exclusão lógica** (`deleted_at`) → lixeira e "desfazer". Exclusão definitiva só esvaziando a lixeira.
- Dados bibliográficos ficam **só** na fonte; a tabela "mescla" na apresentação.
- `role` nos campos garante que renomear "Autores" para "Autoria" não quebra a referência.
- Âncora do destaque guarda **retângulos em coordenadas do PDF** + **citação textual** (texto exato + contexto). Assim dá para reencontrar e validar o trecho, e detectar quando não bate mais.

## 4. Os pontos tecnicamente difíceis (e como resolver)

1. **Tabela com "células mescladas" + 90 colunas + virtualização.** `rowspan` em tabela HTML não combina com virtualização de linhas. Solução: virtualizar por **bloco de artigo**. Cada bloco é um item com CSS Grid: as colunas gerais ocupam `grid-row: 1 / -1` (célula alta única) e cada trecho é uma linha do grid. Colunas de identificação fixas à esquerda (`position: sticky`), cabeçalho de 2 níveis fixo no topo, virtualização horizontal por grupo de categoria. Com 100 fontes × ~30 trechos (~3.000 linhas) isso fica fluido.
2. **Destaques robustos no PDF.** pdf.js gera a camada de texto; a seleção do usuário vira retângulos por página (normalizados) + texto. Seleções entre páginas viram vários retângulos e `page_start/page_end`. Trecho com várias categorias: fundo na cor principal + faixa lateral/sublinhado com as demais cores; ao clicar, popover lista todas.
3. **Legibilidade das cores fortes.** Para cores claras, desenhar o destaque sobre o canvas do pdf.js com `mix-blend-mode: multiply` mantém as letras pretas visíveis "por cima" da cor — atende o pedido de cor atrás das letras. Para cores escuras (Azul `#1654B8`, Roxo uva, Bordô, Marrom, Verde `#208000`) com 65–100% de opacidade, texto preto fica ilegível: nesses casos, tornar visível a camada de texto do pdf.js naquele trecho, em branco (contraste calculado por WCAG). Validar no protótipo da Etapa 2.
4. **Página impressa ≠ página do arquivo.** Campo `page_offset` por fonte (ex.: página 1 do arquivo = p. 145 do periódico) + ajuste manual por trecho. A tabela e as citações mostram a página impressa; o "abrir no PDF" usa a página do arquivo.
5. **Referência ABNT como "fórmula".** Formatador em TypeScript puro, **um modelo por tipo de fonte**, que recebe os dados pelo `role` e devolve: texto rico (negrito no destaque) + lista de **pendências**. Testes "golden" com exemplos da norma para cada tipo. Versão da norma exibida na interface. Referência manual alternativa fica em campo próprio e nunca é sobrescrita. *Pesquisa:* a ABNT publicou a **NBR 6023:2025** (3ª ed., 21/05/2025); muitas instituições ainda seguem a de 2018 → confirmar com a orientação antes de implementar as regras. Comparar a saída com o estilo ABNT do Zotero como conferência.
6. **Autosave honesto.** Cada edição é uma transação SQLite via IPC; o indicador só mostra "Salvo" quando a promessa resolve. Em erro: mantém o texto no editor, mostra "Erro ao salvar" e botão de tentar de novo. Rascunhos salvos com debounce (~800 ms) + versão a cada N minutos.
7. **Backup.** Automático diário: `VACUUM INTO` do SQLite + manifesto, compactado com os PDFs novos num `.zip` numa pasta escolhida por ela (pode ser no iCloud Drive). Restaurar = escolher o `.zip`. **Não** colocar o banco *ativo* dentro do iCloud Drive (sincronização pode corromper o SQLite); só os backups.

## 5. Entrega no MacBook

- Desenvolvimento e testes acontecem neste PC Windows (Electron roda igual).
- O `.dmg` para Mac **precisa ser gerado num Mac**: ou rodando `npm run build:mac` no próprio MacBook, ou via **GitHub Actions** com runner `macos-latest` (gera build Apple Silicon/Intel automaticamente).
- Sem conta Apple Developer (US$ 99/ano) o app não é notarizado: na primeira abertura o macOS bloqueia e é preciso liberar em **Ajustes do Sistema → Privacidade e Segurança → Abrir mesmo assim**. Para uso pessoal isso é aceitável; com a conta paga dá para assinar e notarizar.
- Atualizações: `electron-updater` com releases do GitHub (opcional), ou só reinstalar o `.dmg`.

## 6. Plano de entrega (alinhado ao §17 dos requisitos)

| Etapa | Entrega | Validação com a pessoa usuária |
|---|---|---|
| 0 | Esqueleto Electron + React + SQLite + migrações + autosave + lixeira + backup manual | App abre no Mac, cria projeto, fecha e reabre sem perder nada |
| 1 | Projetos, biblioteca, campos editáveis, **tabela em blocos** com dados fictícios, categorias com 5 colunas, ocultar/recolher/reordenar | Comparar com `referencias/tabela-exemplo-*.png` — **ponto de go/no-go do visual** |
| 2 | Leitor pdf.js, barra de categorias, destaques vinculados e comuns, linhas automáticas, edição sincronizada leitor ↔ tabela, "abrir na passagem", trecho manual | Ler um artigo real de ponta a ponta |
| 3 | Formatador ABNT (tipos da lista) + pendências, DOI/Crossref, busca, filtros (com "sem resposta"), Trechos por tema, objetivos, exportação Excel/CSV | Conferir referências de 10 fontes reais |
| 4 | Rascunhos (TipTap), inserir trecho com origem, export .docx/PDF, layouts de até 3 painéis, backup automático e restauração | Checklist completo do §16 com 100 PDFs |
| 5 | OCR, multi-categoria completa, referência manual alternativa, busca no texto integral, refinamentos | Conforme uso real |

## 7. Decisões a levar para a pessoa usuária

1. Qual edição da NBR 6023 a orientação exige (2025 ou 2018)?
2. Trecho em várias categorias: na tabela, **uma linha com vários conjuntos preenchidos** (recomendado, respeita "uma linha = um trecho") ou uma linha por categoria? E só o comentário é compartilhado, ou síntese/nota/objetivo também?
3. Mapeamento inicial categoria → cor (13 categorias, 20 cores).
4. Onde ficam os backups automáticos (sugestão: pasta no iCloud Drive) e com que frequência.
5. Vale pagar a conta Apple Developer para evitar o aviso de "app não verificado"? (Não é necessário.)
6. Nome definitivo do app. Por enquanto usar **MinhaPesquisaAcademica**, definido num lugar só (ex.: `productName`/`appId` do `electron-builder` e título da janela) para ser fácil de trocar. Hoje o código ainda usa "Minha Pesquisa" (`package.json`, `src/main/index.ts`, `src/renderer/index.html`). Atenção: mudar `name`/`productName` muda a pasta de dados do Electron (`userData`), então trocar só junto com uma migração da pasta ou antes de haver dados reais.

## 8. Decisões tomadas na implementação (Etapas 0 e 1)

- **SQLite nativo do Node (`node:sqlite`) em vez de `better-sqlite3`.** O `better-sqlite3` não tem binário pronto para o Electron 45 e exigiria ferramentas de compilação; o módulo embutido do Node (SQLite 3.54) funciona dentro do Electron sem compilar nada — simplifica também o build no Mac.
- **Tabela em `<table>` HTML com `rowSpan`** em vez de TanStack Table: é exatamente o modelo de "células mescladas" da planilha dela, com cabeçalho de 2 níveis e coluna da fonte fixos. Virtualização fica para quando houver volume real (100 PDFs) e for medida a necessidade.
- **Campos com `role`**: títulos, autores, datas etc. têm função interna fixa; o nome visível é livre.
- **Valores de campos em JSON** (`source_values`, `excerpt_values`): autores como lista `{family, given, org}`, datas como `{y, m, d}` parciais.
- **Exclusão lógica** em projetos, fontes, trechos, categorias, campos e opções; "Excluir definitivamente" só pela lixeira.
- **Backup automático diário** ao abrir o app (10 últimos) + backup manual e restauração (com cópia de segurança antes de restaurar).
- **Colunas visíveis por padrão**: as mesmas da planilha de referência (fonte, autores, datas, referência, status); os demais campos ficam na ficha da fonte e podem ser mostrados em "Colunas".
- **Mapeamento provisório categoria → cor** em `src/main/template.ts` (a confirmar com a pessoa usuária).

## 9. Decisões tomadas na Etapa 2 (leitor de PDF)

- **pdf.js 6** desenha cada página num canvas e, por cima, a camada de texto selecionável. Só as páginas perto da área visível são desenhadas (rolagem leve em PDFs longos). Fontes padrão, mapas de caracteres e decodificadores do pdf.js são copiados para o app no build (nada é baixado da internet).
- **Âncora do destaque**: retângulos normalizados (0–1) por página + o texto exato selecionado. Não depende do zoom nem do tamanho da tela. O texto é limpo ao salvar (hífen de quebra de linha, espaços).
- **Destaque por categoria = trecho na tabela** (mesmo registro): o destaque guarda `excerpt_id`. Excluir o trecho manda os dois para a lixeira juntos e a restauração traz os dois. "Remover só a marcação" mantém o trecho e mostra "sem marcação" na tabela.
- **Destaque comum** fica só no PDF (cor da paleta) e pode ser enviado para a tabela depois.
- **Cores**: claras usam mistura *multiply* (texto preto continua legível). Escuras invertem a região e aplicam a cor por trás, deixando o texto branco. Opacidade ajustável de 65% a 100% (salva no projeto). Trecho em várias categorias mostra as outras cores como um filete abaixo da linha.
- **PDF digitalizado** (sem texto): o app avisa e oferece "Marcar área" — retângulo + texto digitado, registrado como inserção manual ligada à área. OCR fica para depois.
- **Arquivo repetido**: o PDF é identificado pelo SHA-256; se já existir no projeto, o app pergunta (abrir o existente ou cadastrar mesmo assim). Nova versão de um artigo = nova fonte.
- Onde parou a leitura é salvo por arquivo (`last_page`).

## 10. Decisões tomadas na Etapa 3

- **Formatador ABNT** em `src/shared/abnt.ts`, função pura testada (`npm test`, um caso por tipo). Recebe os dados por *função* do campo (role), então renomear campos não quebra a referência. Cada tipo de fonte (lista editável) aponta para um **modelo** (`options.tkey`): a pessoa usuária pode renomear tipos ou criar novos escolhendo o modelo mais próximo em Configurações → Menus.
- Regras aplicadas: autoria em `SOBRENOME, Prenome` separada por `;`; entidade com o primeiro nível em maiúsculas (`BRASIL. Ministério…`); sem autoria → entrada pelo título com a primeira palavra em maiúsculas; destaque em negrito no periódico/veículo (artigo, notícia) ou no título (livro, relatório, página, documento) ou no título do livro (capítulo); periódico com mês e ano; edição só a partir da 2ª; `[S. l.]`, `[s. n.]`, `[s. d.]` quando falta e **sempre apontado como pendência**.
- **Edição da norma**: o formatador segue as regras gerais da NBR 6023:2018 e mostra isso na ficha. Quando a orientação confirmar 2018 × 2025, ajustamos os detalhes que mudarem e acrescentamos testes.
- Campos novos (migração v3): *Título do livro*, *Organizadores do livro* (capítulos) e *Descrição física* (livro, relatório, vídeo).
- **DOI**: consulta ao Crossref feita pelo processo principal (sem e-mail/identificação pessoal). O app mostra uma comparação campo a campo antes de gravar; o que ela digitou vem **desmarcado**; o que for gravado fica marcado como "importado (DOI)" e vira manual ao ser editado. Também procura o DOI no texto das primeiras páginas do PDF.
- **Busca e filtros** ficam no estado da interface (não alteram dados). Filtros de fonte (fonte, autoria, ano, tipo, status, perguntas Sim/Não com "sem resposta" ≠ "Não") e de trecho (categoria, objetivo); a busca de texto ignora acentos. Com filtro de categoria, a tabela mostra só as colunas dessas categorias.
- **Trechos por tema** é outra visão dos mesmos registros: editar comentário/síntese/nota/objetivo ali muda a tabela.
- **Exportação**: Excel com blocos mesclados, cabeçalho em dois níveis e cores das categorias (ExcelJS); CSV com uma linha por trecho (separador `;` e BOM para abrir com acentos no Excel); escolha explícita entre projeto completo e resultado filtrado; exportação por tema.

## 11. Decisões tomadas na Etapa 4

- **Editor**: TipTap 3 (ProseMirror). O documento é guardado como JSON do editor (`drafts.content_json`, migração v4); salvamento automático 0,7 s depois da última tecla, e o indicador fica em "Salvando…" enquanto houver texto não gravado. Formatação: estilo de parágrafo (títulos 1–3), Times New Roman/Arial, tamanho, espaçamento 1 / 1,5 / 2, negrito/itálico/sublinhado, alinhamento, listas, cor do texto, realce e tabelas simples (inserir/remover linha e coluna). Desfazer/refazer do próprio editor.
- **Vários rascunhos** por projeto, com nome, ordem e exclusão para a lixeira. **Versões**: uma versão automática a cada 10 min de edição e outra sempre antes de restaurar (restaurar nunca perde o texto atual).
- **Inserir trecho**: painel lateral com busca e filtro por categoria; ela escolhe inserir a **citação literal** (entre aspas, com página), a **síntese** ou o **comentário**. Cada inserção é um elemento próprio com a identificação de origem autor-data (`COSTA, 2026, p. 4`), visualmente distinto (literal com fundo verde-claro, síntese sublinhada, comentário cinza em itálico). O texto fica **congelado como inserido**; se o registro de origem mudar, aparece ⚠ e ela escolhe "Atualizar para o texto atual" ou "Manter como está". Se o trecho for excluído, o texto inserido continua e o aviso diz isso. Sem autoria/data, a citação mostra `[S. a.]`/`[s. d.]` em vez de inventar.
- **Exportação**: Word (.docx, pacote `docx`, Times 12, margens ABNT 3/2 cm, tabelas, listas, negrito/itálico/cores/realce; abre no Google Docs) e PDF (impressão A4 do HTML do rascunho, sem scripts). O comentário inserido sai marcado como "[Comentário sobre …]" para não ser confundido com citação.
- **Painéis**: até 3 áreas com 5 layouts (1; 2 lado a lado; 3 colunas; 1 grande + 2 empilhadas; 2 em cima + 1 embaixo). Cada área escolhe o que mostrar (Leitura, Revisão, Temas, Rascunhos, Biblioteca), tem estado próprio (PDF e rascunho abertos), maximizar/restaurar e divisórias arrastáveis. Os painéis com PDF ou rascunho aberto ficam montados mesmo escondidos, então trocar de layout ou maximizar não perde posição de leitura nem texto. O botão "PDF" da tabela usa um painel de leitura já visível, sem tirar a tabela da tela. O layout fica salvo no computador (não no banco). Projetos e Configurações abrem em tela cheia, por cima dos painéis.

## 12. Decisões tomadas na Etapa 5

- **OCR** com tesseract.js 7 rodando no processo principal (sem internet). Os modelos de português e inglês (`best_int`, ~4 MB) vêm com o app e são copiados para `ocr-idiomas/` na pasta de dados no primeiro uso. O leitor desenha a página em alta resolução, o OCR devolve palavras com posição e o app cria uma camada de texto invisível por cima da imagem: dá para selecionar, destacar e buscar como num PDF com texto. O resultado fica guardado (`page_texts`, migração v5), então cada página é reconhecida uma vez só. Trechos criados sobre o OCR ficam marcados "OCR" na tabela; a correção de transcrição (que preserva o original) serve para os erros de leitura. Página digitalizada ganha o botão "Reconhecer texto (OCR)"; PDF todo digitalizado ganha "Reconhecer texto" para todas as páginas, com progresso e "Parar". "Marcar área" continua como alternativa.
- **Várias categorias**: na barra da seleção, "Várias categorias…" permite marcar mais de uma antes de enviar (★ = principal). Continua sendo **um** registro: uma linha na tabela com os conjuntos de cada categoria preenchidos e o comentário compartilhado; no PDF a cor principal destaca e as outras aparecem num filete. Ainda é a recomendação a confirmar com a pessoa usuária (§7, item 2).
- **Busca no texto integral**: o texto de cada página é guardado ao abrir o PDF (ou em "Buscar nos PDFs → Preparar todos agora") num índice FTS5 do SQLite que ignora acentos. "Buscar nos PDFs" (barra superior) fica separado da busca da tabela, agrupa por arquivo, mostra a página e o trecho com o termo, e abre o leitor na página com o termo realçado. Dentro do leitor, "Buscar" (Ctrl/⌘+F) procura só no PDF aberto, com anterior/próximo.
- **Referência manual alternativa**: "Escrever à mão" na ficha da fonte (com `**negrito**`). Ela é usada na tabela e nas exportações, marcada "manual". O app guarda qual era a referência calculada no momento: se os dados da fonte mudarem, aparece um aviso com a nova calculada e as opções manter, editar ou usar a calculada. Nunca troca sozinho.
- **Capacidade** (`npm run desempenho`, Windows, 100 PDFs × 15 páginas, 1.500 trechos, 300 em duas categorias):

  | Ação | Tempo |
  |---|---|
  | Ler todos os dados do projeto | ~80 ms |
  | Abrir o app e desenhar a tabela | ~0,3 s |
  | Busca nos registros | ~0,3 s |
  | Trocar para Trechos por tema | ~0,3 s |
  | Abrir um PDF no leitor | ~0,5 s |
  | Preparar a busca nos 100 PDFs (1.500 páginas, uma vez só) | ~20 s |
  | Busca no texto integral | ~0,4 s |
  | Memória total do app | ~570 MB |

  Para chegar nisso, a tabela passou a desenhar só os blocos perto da área visível quando há mais de 25 fontes (antes: 2,5 s, 224 mil elementos na tela e 2,1 GB de memória com a tabela ao lado do PDF). Banco com esse volume: ~18 MB. OCR: ~1 s por página no Windows de teste.

