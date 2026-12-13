# Plataforma pessoal de pesquisa acadêmica — Base de conhecimento (requisitos)

> Fonte: documento de pedido e alinhamento funcional de 11/12/2026, escrito pela pessoa usuária (mantido fora do repositório).
> Este arquivo condensa o documento original em requisitos verificáveis. Em caso de dúvida, o documento original (fora do repositório) é a referência final.
> Imagens de referência em `docs/referencias/`.

**Legenda de status** (o próprio documento usa três níveis):
- **[DEF]** Definido — pedido expresso ou já confirmado pela pessoa usuária (inclui as respostas do tópico 21).
- **[PROP]** Proposta para implementação — sugestão a confirmar antes de virar definitivo.
- **[OPC]** Opcional — melhoria futura; não pode bloquear o funcionamento principal.

---

## 1. Objetivo e princípio central

Ferramenta pessoal para organizar pesquisas acadêmicas (principalmente a revisão de literatura de uma iniciação científica): reunir artigos, ler e destacar PDFs, organizar trechos numa tabela personalizável, registrar interpretações e escrever rascunhos com o material ao lado.

**Problema a resolver:** hoje ela lê, copia trechos para uma planilha, anota autor e página, separa por assunto e depois tem que reencontrar tudo para escrever. **A organização deve acontecer durante a leitura**: destacar um trecho com a cor de uma categoria já cria a linha na tabela, ligada à fonte original.

**Frase-guia:** "ler, destacar e analisar sem refazer a organização depois". Leitor, tabela e rascunhos trabalham juntos e preservam a origem de tudo.

Restrições gerais:
- [DEF] Uso principal no **computador (MacBook)**, com mouse e teclado. Celular/iPad não são prioridade.
- [DEF] Uso **pessoal**, um único usuário. Sem colaboração, edição simultânea ou compartilhamento público. Documentos acessíveis só a ela.
- [DEF] **Nada fixo no código** sobre a pesquisa de exemplo: colunas, categorias, países, cores e opções são configuração inicial de exemplo, todas editáveis.
- [DEF] **Sem chat de IA**. Nenhuma etapa central pode depender de IA. Extração por IA é [OPC] e depende de avaliação de custo.
- [DEF] A escolha de linguagem, banco, framework e hospedagem é do desenvolvedor (ver `02-analise-arquitetura.md`).

---

## 2. Áreas (menu lateral)

| Área | Para que serve |
|---|---|
| Projetos | Separar pesquisas e suas configurações |
| Biblioteca | Cadastrar e localizar fontes, PDFs e links |
| Leitura | Abrir documentos, destacar passagens e anotar |
| Revisão de literatura | Tabela completa, em blocos por artigo |
| Trechos por tema | Passagens de vários artigos sobre uma categoria |
| Rascunhos | Escrever com acesso às fontes e anotações |
| Configurações do projeto | Campos, categorias, cores, objetivos, listas de opções |

Fluxo central: criar projeto → definir categorias → adicionar fonte → conferir dados → ler e destacar → comentar e analisar → consultar tabela e temas → escrever → exportar.

Referência visual do layout: `docs/referencias/mockup-layout-3-paineis.png` (menu lateral "Minha Pesquisa", projeto no topo, indicador "Salvo", seletor de layout, PDF + tabela + rascunho).

---

## 3. Projetos e biblioteca de fontes

- [DEF] Cada projeto tem suas próprias fontes, categorias, tabela, objetivos específicos e rascunhos.
- [DEF] Adicionar **PDF manualmente** é o principal.
- [DEF] Cadastrar fonte **sem PDF** (e antes da leitura). Campos preenchidos aos poucos. "Ter as infos no mesmo lugar é tão importante quanto as automatizações" — fontes que não dá para baixar também entram.
- [OPC/desejado] Cadastrar por **link ou DOI**. Se não der para abrir o texto, botão "abrir página original" + opção de anexar o PDF depois.
- [DEF] Biblioteca mostra no mínimo: título, autoria, tipo de fonte, status de leitura; com busca e acesso ao documento e ao bloco correspondente na tabela.
- [PROP] Aviso de possível duplicata (mesmo DOI ou arquivo): oferecer abrir o registro existente. Nunca unir ou substituir automaticamente.
- [DEF, tópico 21] **Nova versão de um PDF** é cadastrada separadamente; o arquivo anterior fica preservado com marcações e análises. Não transferir marcações automaticamente.

---

## 4. A tabela de revisão — requisito mais importante

Referência visual: `docs/referencias/tabela-exemplo-1.png` e `tabela-exemplo-2.png`.

### 4.1 Um artigo = um bloco de linhas
- [DEF] Cada artigo ocupa um **bloco**. Cada trecho destacado = **uma nova linha** dentro do bloco.
- [DEF] As colunas de informações gerais (título, autores, datas, referência…) aparecem **unificadas verticalmente** (como células mescladas) cobrindo todas as linhas do bloco. Aparecem uma única vez.
- [DEF] A unificação é **automática**: ela nunca mescla/desmescla nada manualmente. Pode ser implementada com agrupamento + apresentação equivalente.
- [DEF] Dados bibliográficos **não são duplicados** em cada linha (no modelo de dados nem na tela).
- [DEF] Fonte sem destaques continua visível, com indicação de "sem trechos" ([PROP]: uma linha vazia de apresentação até o primeiro destaque).

### 4.2 Uma linha = um trecho
- [DEF] Um trecho da categoria "Militar" preenche só o conjunto de colunas de Militar; os outros conjuntos ficam vazios naquela linha.
- [DEF] **Nunca** colocar dois trechos diferentes na mesma linha para ocupar espaços vazios. As lacunas são intencionais (preservam identidade e ordem de leitura).
- [DEF, tópico 21] **Ordem das linhas = ordem no artigo** (página e posição na página), independente da ordem em que ela destacou. [PROP] opção de ordenar por data de criação.
- [DEF] Ordenações e filtros nunca separam um trecho de sua fonte nem desfazem o agrupamento por artigo.

### 4.3 Exemplo
Artigo A com 11 trechos → 11 linhas; Título, Autores, Datas e Referência aparecem uma vez, abrangendo as 11 linhas. Artigo B começa num novo bloco logo abaixo.

---

## 5. Campos gerais de cada fonte (nível artigo)

Todos editáveis (adicionar, renomear, reordenar, ocultar, remover). Campos não aplicáveis podem ficar vazios — nunca obrigar.

| Campo inicial | Comportamento |
|---|---|
| Título | Texto |
| Subtítulo | Separado do título |
| Autores | Vários, nome e sobrenome separados, ordem preservada; aceita **autoria institucional** |
| Nome do periódico | Quando aplicável |
| Editora | Campo próprio, não confundir com periódico |
| Local | Local de publicação |
| Volume (v.) | Texto ou número |
| Número/fascículo (n.) | Separado de volume |
| Edição | Distinto de número/fascículo |
| Página inicial e final | Intervalo da publicação (não é a página do destaque) |
| Data de publicação | Ano e mês se houver; **datas incompletas ficam incompletas** (não inventar dia/mês) |
| Jurisdição | Quando pertinente (documentos oficiais) |
| Órgão | Entidade responsável |
| Subdivisão | Subdivisão institucional |
| Link | URL original |
| Data de acesso | Dia, mês, ano; editável; **não muda sozinha** ao abrir o PDF nem ao exportar |
| Tipo de fonte | Lista editável (artigo, livro, capítulo, relatório, página de site, documento oficial…) |
| Referência ABNT | **Coluna calculada** (ver §9) |
| Descreve papel da IA como instrumento de poder? | Menu Sim/Não, inicialmente **sem resposta** |
| Se sim, como? | Imediatamente ao lado; texto livre |
| Relação entre inovação tecnológica e equilíbrio de poder entre Estados? | Menu Sim/Não, inicialmente sem resposta |
| Se sim, qual a relação identificada? | Imediatamente ao lado; texto livre |
| Status de leitura | Menu editável |

Sugestões adicionais: DOI e identificador interno da fonte; [PROP] síntese geral do artigo como campo separado.

Regras:
- [DEF] **Sem resposta ≠ Não** (três estados: vazio, Sim, Não), inclusive em filtros.
- [DEF] Mudar Sim → Não depois de escrever a explicação **não apaga** o texto silenciosamente (preservar ou pedir confirmação).
- [DEF, tópico 21] Status iniciais: **Ler, Lendo, Lido, Fichado, Descartado** (editável). "Descartado" não é excluído; guardar a decisão e, se quiser, o motivo.

---

## 6. Categorias e campos de cada trecho (nível trecho)

### 6.1 Categorias iniciais (todas editáveis)
1. Argumento central
2. Conclusões
3. Teorias
4. Conceitos e definições
5. Palavras-chave
6. Metodologia e desenho da pesquisa
7. Evidências
8. Casos e mecanismos – país 1
9. Casos e mecanismos – país 2
10. Casos e mecanismos – país 3
11. Casos e mecanismos – país 4
12. China v. USA
13. Gaps, limitações e debates

"País 1–4" e "China v. USA" são exemplos renomeáveis, não regras do software.

### 6.2 Cada categoria = conjunto de 5 colunas (nesta ordem)
| Coluna | Conteúdo |
|---|---|
| *Nome da categoria* | Passagem original selecionada no documento |
| Comentários | Observação dela sobre a passagem |
| Síntese | Reformulação/resumo da passagem (separada do original) |
| Nota de análise entre fontes | Interpretação relacionando a outras fontes |
| Objetivo específico relacionado | Menu com opções definidas no projeto |

- [DEF] Esses 4 campos pertencem **à linha do trecho**, não ao artigo.
- [DEF] Nota entre fontes aceita texto livre desde o início. [OPC/desejado] vincular outros artigos/trechos na nota e abri-los a partir dela; vínculo nunca obrigatório.
- [DEF, tópico 21] Objetivos iniciais: **Objetivo 1, 2, 3, 4** (editáveis, adicionar/remover). **Um objetivo por trecho**, podendo ficar vazio.
- 13 categorias × 5 = **65 colunas temáticas** + ~23 gerais.

### 6.3 Controle de visualização da tabela larga [PROP]
- Cabeçalho em dois níveis (categoria em cima, 5 campos embaixo).
- Expandir/recolher grupos; mostrar/ocultar categorias; redimensionar colunas; quebra de linha; editor ampliado para textos longos; rolagem horizontal; cabeçalho fixo e identificação curta do artigo fixa à esquerda.
- [DEF] Ocultar/recolher **só altera a visualização**, nunca apaga dados.
- [DEF] Reordenar uma categoria move o conjunto de 5 colunas junto.
- [DEF] Botão "editar estrutura" é diferente de "ocultar colunas".

---

## 7. Personalização de campos e categorias

- [DEF] Adicionar, renomear, reordenar, ocultar e remover campos; editar opções de menus. Deixar claro se o campo é **da fonte** ou **do trecho**.
- [DEF] Categoria: renomear e mudar cor. Renomear mantém os trechos associados. Mudar cor atualiza marcações no PDF e a tabela.
- [DEF] Adicionar categoria cria automaticamente as 5 colunas, sem código específico.
- [DEF] Remover coluna/categoria/opção com conteúdo **nunca apaga sem aviso**. [PROP] oferecer: ocultar, migrar registros para outra categoria, ou excluir com confirmação e recuperação. Mesmo cuidado ao mudar tipo de campo (ex.: texto → menu).
- [DEF] Campos usados pelo formatador bibliográfico mantêm a **função interna** mesmo se o nome visível mudar ("Autores" → "Autoria" não quebra a referência). Remover um campo necessário mostra o impacto.

---

## 8. Leitor de PDF, destaques e anotações

### 8.1 Leitura
- [DEF] Abrir PDF, navegar páginas, zoom, selecionar texto, destacar, comentar.
- [DEF] Retomar na página onde parou.
- [DEF] Abrir a passagem original a partir do registro (da tabela, da visão por tema, do rascunho).

### 8.2 Destaque vinculado a categoria
- [DEF, tópico 21] Ao selecionar uma passagem aparece uma **pequena barra com cores + nomes** das categorias. Clicou numa categoria → marcação aplicada e trecho entra **automaticamente** na tabela, **sem confirmação adicional**.
- [DEF] Comentário, síntese, nota e objetivo podem ser preenchidos na hora ou depois, pelo leitor ou pela tabela (é o mesmo dado).
- [DEF] **Destaque comum** (só visual, não vai à tabela), visualmente distinguível do destaque vinculado. Não é obrigatório classificar tudo.
- [DEF] Corrigir a categoria de um trecho move junto comentário, síntese, nota e objetivo; marcação no PDF e linha continuam apontando para o mesmo trecho.
- [PROP] Mostrar nome e cor juntos; a categoria não pode depender só de distinguir tons parecidos; evitar a mesma cor com dois destinos automáticos ambíguos no mesmo projeto.

### 8.3 Cores
- [DEF] Cor como **fundo por trás das letras**, **opacidade ajustável entre 65% e 100%**.
- [DEF] Associação cor ↔ categoria configurável. Mínimo 20 cores (ela citou 25 como ideal; permitir adicionar cores personalizadas).
- Paleta inicial:

| Cor | HEX | Cor | HEX |
|---|---|---|---|
| Verde pastel | `#D8FFA2` | Rosa neon | `#FF00B1` |
| Verde neon | `#00FF00` | Vermelho | `#CC1100` |
| Verde | `#208000` | Bordô | `#760000` |
| Azul pastel | `#B2EBFF` | Laranja pastel | `#FFA042` |
| Azul neon | `#00F4FF` | Laranja | `#FF6000` |
| Azul | `#1654B8` | Amarelo pastel | `#FFFF80` |
| Roxo pastel | `#CFB5F3` | Amarelo | `#FFEC00` |
| Roxo neon | `#A600FF` | Cinza clarinho | `#D4D9DB` |
| Roxo uva | `#95007D` | Cinza | `#9EA0A3` |
| Rosa pastel | `#FFD6F2` | Marrom | `#78511D` |

> Atenção: cores escuras (Azul `#1654B8`, Roxo uva, Bordô, Marrom, Verde `#208000`) com opacidade ≥65% atrás de texto preto ficam ilegíveis → o leitor precisa trocar a cor do texto para branco sobre fundos escuros (cálculo de contraste automático).

### 8.4 Integridade da passagem e da localização
- [DEF] Texto original separado dos textos dela. Editar a síntese nunca altera a citação literal.
- [DEF, tópico 21] **Correção da transcrição** (palavras quebradas, caracteres errados) é permitida, identificada como correção, **preservando o texto extraído original** para conferência. Não altera o PDF.
- [DEF] Cada trecho guarda posição no documento e página. **Página do arquivo ≠ página impressa** do artigo — prever essa distinção para não citar página errada. Seleções que atravessam páginas → intervalo de páginas.
- [DEF, tópico 21] PDFs escaneados (imagem): melhor suporte possível a **OCR** para permitir seleção e destaque. Se não der, explicar a limitação e permitir **trecho manual** (fonte + página), identificado como inserção manual.

### 8.5 Trecho em várias categorias
- [PROP original] Categoria principal + etiquetas secundárias pesquisáveis.
- [OPC, tópico 21 — preferência dela] Associar a mesma passagem a **várias categorias**. Ela aparece em todas as escolhidas com **comentário compartilhado** (editar em uma reflete nas outras). Todas as aparições continuam ligadas ao mesmo trecho original. Na barra de seleção deve ser possível acrescentar outras categorias e corrigir associações depois.
- [DEF] Nunca duplicação silenciosa.
- [DEF, tópico 21] Exibição no PDF de trecho com várias cores: escolher apresentação que identifique as associações sem prejudicar a leitura; ao selecionar a marcação, todas as categorias ficam visíveis.
- **A decidir:** na tabela, o trecho multi-categoria ocupa uma linha com vários conjuntos preenchidos, ou uma linha por categoria? Síntese/nota/objetivo também são compartilhados ou só o comentário?

### 8.6 Exclusão de marcações [DEF, tópico 21]
Ao apagar um destaque, escolher entre:
1. remover só a marcação visual (trecho e notas ficam, como "trecho sem marcação ativa"); ou
2. excluir trecho + marcações + notas (avisar que afeta todas as categorias onde aparece; permitir desfazer).

Remover apenas uma associação de categoria não apaga o trecho nem o comentário compartilhado. Nunca deixar link que pareça válido apontando para localização inexistente.

---

## 9. Dados bibliográficos e Referência ABNT calculada

- [DEF] A coluna **Referência ABNT funciona como fórmula**: recebe os campos, aplica o **modelo do tipo de fonte** e gera a referência. Corrigiu nome/título/data → referência atualiza.
- [DEF] Não é uma concatenação única: cada tipo tem sua regra (ordem, pontuação, destaque em negrito).
- [DEF] Tipos mínimos pedidos (texto do item 2 + tópico 21):
  - artigo científico on-line
  - artigo científico impresso
  - documento governamental / oficial on-line
  - notícia on-line
  - livro
  - capítulo de livro
  - relatório
  - página da internet
  - vídeo
- [DEF] Estilo e versão da ABNT **identificados na ferramenta** e **testados** por tipo. (Nota de pesquisa: existe a **ABNT NBR 6023:2025**, 3ª edição, de 21/05/2025; muitas instituições ainda usam a de 2018 — confirmar com a orientação qual adotar.)
- [DEF] Não inventar dados. Mostrar **pendências** (campos faltando para aquele tipo). Autoria aceita vários autores em ordem e entidades coletivas. Datas incompletas continuam incompletas. Data de acesso é a informada, não a do dia de exportação.
- [PROP] Formatador separado dos dados (permite outro estilo no futuro).
- [PROP] Referência manual alternativa para casos não cobertos, marcada como manual; uma atualização nunca apaga intervenção manual sem aviso.
- [DEF] Preenchimento manual sempre funciona. [DEF, tópico 21] Preenchimento automático "mais completo e confiável que for viável": DOI, metadados do arquivo, outras fontes de metadados. Dados importados ficam marcados como importados, revisáveis e editáveis. **Não sobrescrever correções manuais sem perguntar.**

---

## 10. Busca, filtros e visão por tema

- [DEF] Buscar fontes por título e autor; buscar palavras em trechos, comentários, sínteses e notas.
- [OPC/desejado] Busca no texto integral dos PDFs, apresentada **separada** da busca nos registros.
- [DEF] Filtros: artigo, autoria, ano, tipo de fonte, status, categoria, etiqueta, objetivo específico, perguntas Sim/Não (distinguindo **sem resposta** de **Não**).
- [DEF] Filtrar na tabela mantém o vínculo trecho↔artigo; dados gerais continuam identificando o conjunto visível; limpar filtro não perde nem duplica trechos.
- [DEF] **Trechos por tema**: reúne passagens de várias fontes numa categoria, com comentários, sínteses e análises; cada item mostra a origem e abre o PDF na passagem. É **outra visão dos mesmos registros**, não cópias.

---

## 11. Área de trabalho com até 3 painéis

Referências: `mockup-layout-3-paineis.png` e `referencia-janelas.jpeg`.

- [DEF] Menu lateral + área principal limpa por padrão.
- [DEF] Layouts: (a) 1 área; (b) 2 lado a lado; (c) 3 colunas; (d) 1 grande à esquerda + 2 empilhadas à direita; (e) 2 em cima + 1 maior embaixo.
- [DEF] Cada painel mostra: artigo (PDF), tabela, trechos por tema ou rascunho. Dois artigos diferentes ao mesmo tempo.
- [DEF] Rolagem/posição independentes; divisórias ajustáveis; maximizar um painel temporariamente e voltar.
- [DEF] Trocar o layout **não perde** posição de leitura nem texto em edição.
- [DEF] Tudo conectado em tempo real: destaque no PDF aparece na tabela ao lado; comentário editado na tabela atualiza o leitor.
- [PROP] Clicar numa fonte usa um painel de leitura já aberto ou pergunta onde abrir; nunca substitui o rascunho em edição silenciosamente.

---

## 12. Editor de rascunhos

- [DEF] Escrever rascunhos (a diagramação final fica no Word/Google Docs).
- [DEF] Ferramentas: Arial e Times New Roman; tamanho da fonte; espaçamento simples, 1,5 e duplo; alinhamento esquerda/centro/direita/justificado; negrito, itálico, sublinhado; cores básicas de texto e realce; tabela simples (inserir/remover linhas e colunas); desfazer/refazer; salvamento automático.
- [DEF] Consultar e **inserir trechos com identificação de origem** (ex.: chip "Artigo A • p. 4"). Diferenciar visualmente transcrição literal × síntese × comentário. Inserção é ação dela, nunca geração automática.
- [PROP] Vários rascunhos nomeados por projeto (Introdução, Revisão de literatura, Anotações preliminares…).
- [PROP] Trecho inserido fica **congelado** como foi inserido; se a origem mudar, avisar e oferecer atualizar, sem reescrever o texto sozinho.
- [DEF] Vínculos com as fontes continuam acessíveis.

---

## 13. Exportação e independência dos dados

- [DEF] Rascunho → **Word (.docx)** e **PDF**, preservando texto, formatação básica, tabelas e identificações de fontes. (.docx deve abrir bem no Google Docs.)
- [PROP] Revisão → **Excel** com agrupamento visual (células mescladas e cores); **CSV** tabular (aqui é aceitável repetir dados do artigo em cada linha); exportação de trechos por tema com fonte, página e campos de análise.
- [DEF] Escolha explícita entre **projeto completo** e **resultado filtrado**.
- [PROP→DEF pelo tópico 21] **Backup completo restaurável**: PDFs, metadados, destaques com posição, categorias, notas, objetivos, rascunhos. Exportar planilha não substitui o backup.

---

## 14. Salvamento, exclusão e recuperação

- [DEF] Salvamento automático com indicador **Salvando / Salvo / Erro ao salvar**. Em erro: manter o conteúdo, permitir tentar de novo, nunca mostrar "Salvo" se falhou.
- [DEF] Recuperar exclusões acidentais (lixeira). Excluir artigo avisa quais trechos/vínculos serão afetados.
- [DEF] Excluir categoria com registros exige migração ou confirmação informada.
- [PROP] Histórico suficiente para recuperar exclusões recentes e versões relevantes de rascunhos.
- [DEF] Salvamento e integridade existem **desde a primeira etapa**, não no final.

---

## 15. Modelo de relações (entidades sugeridas)

| Elemento | Reúne / liga-se a |
|---|---|
| Projeto | Fontes, configurações, objetivos, rascunhos |
| Fonte | Metadados, arquivo/link, status, respostas gerais, referência calculada |
| Trecho | Texto original, localização, fonte, categoria(s) |
| Análise do trecho | Comentário, síntese, nota entre fontes, objetivo (pode ficar no próprio trecho) |
| Categoria | Nome, cor, ordem, conjunto de colunas |
| Campo personalizado | Nome, tipo, nível (fonte/trecho), opções, apresentação |
| Objetivo específico | Opção do projeto, vinculada aos trechos |
| Rascunho | Texto + vínculos com fontes/trechos inseridos |

**Invariante:** um destaque no PDF, uma linha na tabela e um item na visão por tema são **o mesmo registro** (um `trecho`). IDs estáveis: renomear artigo ou categoria nunca quebra vínculos. Células unificadas são apresentação, não duplicação.

---

## 16. Critérios de aceitação (checklist de "pronto para uso")

- [ ] Cadastrar fonte sem trechos → aparece na biblioteca e na revisão, editável.
- [ ] 3 destaques em categorias diferentes → 3 linhas no mesmo bloco; dados fixos unificados.
- [ ] 2 destaques na mesma categoria → 2 linhas separadas, cada uma com seus campos.
- [ ] Destaque comum → aparece no PDF sem criar linha.
- [ ] Alterar comentário no leitor → mesmo conteúdo na tabela e na visão por tema.
- [ ] Trocar categoria de um trecho → trecho e análises acompanham; cor e destino coerentes.
- [ ] Renomear categoria e mudar cor → registros continuam ligados; sem perda.
- [ ] Adicionar categoria → surge o conjunto de 5 colunas sem programação específica.
- [ ] Abrir célula de origem → documento correto abre na passagem.
- [ ] Corrigir autoria → referência atualiza; trechos continuam vinculados.
- [ ] Campo bibliográfico ausente → nada inventado; pendência indicada.
- [ ] Filtrar trechos → fonte identificável; limpar filtro recupera tudo.
- [ ] Ocultar grupo de colunas → dados disponíveis ao reabrir.
- [ ] 3 painéis + ajustar divisórias → conteúdo, posição de leitura e rascunho preservados.
- [ ] Fechar e reabrir o projeto → tudo persiste.
- [ ] Exportar rascunho → texto e formatação legíveis fora da ferramenta.
- [ ] Recuperar exclusão e restaurar backup → registros e vínculos coerentes.

Capacidade de teste [DEF, tópico 21]: biblioteca com **100 PDFs**; maior tamanho de arquivo e quantidade de trechos viáveis; limites técnicos definidos por teste e comunicados claramente.

---

## 17. Ordem de desenvolvimento pedida

1. **Etapa 1:** projetos, cadastro de fontes, campos editáveis, tabela em blocos, categorias com 5 campos. Validar com dados fictícios contra as imagens dela. *(Salvamento e integridade já aqui.)*
2. **Etapa 2:** leitor de PDF, destaques vinculados, criação automática de linhas, comentários, voltar à fonte. **Principal entrega funcional.**
3. **Etapa 3:** referência ABNT calculada, busca, filtros, visão por tema, objetivos, exportação da revisão. DOI conforme viabilidade.
4. **Etapa 4:** rascunhos, exportação Word/PDF, layout de até 3 painéis. Backup, recuperação e testes com documentos reais antes do uso diário.
5. **Depois:** refinamentos de importação, OCR, referência manual alternativa, opcionais. **Não adicionar chat de IA.**

---

## 18. Decisões ainda em aberto

| Tema | Situação |
|---|---|
| Nome do projeto/app | Ainda não definido. Nome provisório: **MinhaPesquisaAcademica** (o mockup mostra "Minha Pesquisa" no menu lateral). Confirmar com a pessoa usuária |
| Instalação/armazenamento | Delegado ao desenvolvedor → ver `02-analise-arquitetura.md` |
| Versão da ABNT | Pedir que a ferramenta identifique a versão. Confirmar com orientador(a): NBR 6023:2025 ou 2018 |
| Trecho multi-categoria | Ela quer (opcional). Decidir: 1 linha com vários conjuntos × 1 linha por categoria; quais campos são compartilhados |
| Cores iniciais por categoria | Paleta definida; falta o mapeamento categoria → cor |
| Página impressa × página do arquivo | Definir UX (deslocamento por fonte + ajuste por trecho) |
| Limites | Testar com 100 PDFs reais |
