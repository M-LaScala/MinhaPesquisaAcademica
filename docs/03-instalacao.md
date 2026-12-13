# Instalação e distribuição

## Para quem vai usar

### No Mac

1. Baixe o arquivo certo para o seu Mac:
   - **`MinhaPesquisa-…-mac-arm64.dmg`**: Macs com chip Apple (M1, M2, M3, M4…). Quase todos os MacBooks de 2021 em diante.
   - **`MinhaPesquisa-…-mac-x64.dmg`**: Macs com processador Intel.
   - Para saber qual é o seu: menu  > **Sobre Este Mac** > linha **Chip** (Apple) ou **Processador** (Intel).
2. Abra o `.dmg` e arraste **Minha Pesquisa** para a pasta **Aplicativos**.
3. **Só na primeira vez**, o Mac avisa que não pôde verificar o desenvolvedor, porque o app ainda não tem certificado da Apple:
   - Abra o app uma vez (vai aparecer o aviso; clique em **OK** ou **Concluído**).
   - Abra **Ajustes do Sistema** > **Privacidade e Segurança**, role até o fim e clique em **Abrir Mesmo Assim** ao lado de "Minha Pesquisa".
   - Confirme com a senha do Mac. Pronto: das próximas vezes abre direto.

### No Windows

1. Baixe **`MinhaPesquisa-…-win-x64.exe`** e dê dois cliques.
2. Se aparecer "O Windows protegeu o computador", clique em **Mais informações** > **Executar assim mesmo**. Isso acontece porque o instalador ainda não tem certificado.
3. O app se instala sozinho, sem perguntas, e cria um atalho na área de trabalho e no menu Iniciar.

### Seus dados

- Ficam só no seu computador: no Mac, em `~/Library/Application Support/Minha Pesquisa/dados`; no Windows, em `%APPDATA%\Minha Pesquisa\dados`.
- **Desinstalar ou instalar uma versão nova não apaga os dados.**
- Para levar tudo para outro computador ou guardar uma cópia: **Configurações > Backup**.

## Para quem desenvolve: como gerar os instaladores

O Windows só gera o instalador do Windows; o `.dmg` precisa de um Mac. Por isso há um fluxo no GitHub Actions (`.github/workflows/instaladores.yml`) que gera os dois nas máquinas da própria GitHub.

- **Testar sem criar versão:** no GitHub, aba **Actions** > **Instaladores** > **Run workflow**. Quando terminar, os arquivos ficam em **Artifacts**, na página da execução.
- **Publicar uma versão:**
  1. Aumente `version` no `package.json` (ex.: `0.2.0`) e commite.
  2. Envie a tag: `git tag v0.2.0` e `git push origin v0.2.0`.
  3. Os instaladores aparecem num **rascunho** em **Releases**. Revise e clique em **Publish release**.
- **Localmente:** `npm run dist:win` (no Windows) ou `npm run dist:mac` (num Mac). Saída em `dist/`.
- **Conferir o app empacotado:** defina `MP_EXE` com o caminho do executável e rode `node scripts/verificar.mjs`, por exemplo no PowerShell: `$env:MP_EXE="dist\win-unpacked\Minha Pesquisa.exe"; node scripts/verificar.mjs`.
- **Ícone:** `build/icon.svg` é o desenho. `npm run icone` gera `build/icon.png`, e o electron-builder converte para `.icns` e `.ico`.

### Onde a pessoa usuária baixa

O repositório é **público**: qualquer pessoa com o link baixa os instaladores na página **Releases**, sem conta no GitHub.
Os dados de pesquisa nunca vão para o repositório; ficam só no computador de quem usa.
Se o repositório virar privado, só quem tiver acesso consegue baixar. Nesse caso, adicione a pessoa como colaboradora ou envie os instaladores por Google Drive ou e-mail.

### Sem certificados (situação atual) × com certificados

| | Sem certificado (hoje) | Com certificado |
|---|---|---|
| Mac | Aviso na 1ª abertura; liberar em Privacidade e Segurança | Abre direto. Exige o Apple Developer Program (US$ 99/ano) e a notarização, que o workflow pode fazer com segredos no GitHub |
| Windows | Aviso do SmartScreen ("Executar assim mesmo") | Some o aviso. Certificado de assinatura de código (pago) ou Azure Trusted Signing |
| Atualização automática | Não há: instalar a versão nova por cima | Possível (electron-updater). No Mac, só com o app assinado |

O app do Mac recebe uma assinatura **ad-hoc** (`identity: "-"`, `hardenedRuntime: false`). Sem ela, Macs com chip Apple dizem que o app "está danificado" e não oferecem como abrir.
