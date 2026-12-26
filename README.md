# Bboard

Editor visual digital para aulas e reuniões: formas, setas conectáveis, lápis, marca-texto, textos formatados, notas adesivas, imagens e PDFs. Feito com React, TypeScript, Vite e React Konva. Funciona no navegador (IndexedDB, inclusive offline) ou com um servidor próprio (SQLite) para acessar os quadros de outros computadores.

## Executar

Requer Node.js 24 ou superior.

```sh
npm ci
npm run dev
```

Abra http://127.0.0.1:5173. No PowerShell, se a política de scripts bloquear o npm, substitua `npm` por `npm.cmd`. Use sempre o mesmo endereço, porta e perfil do navegador: os quadros locais pertencem a essa origem.

## Usar o quadro

| Ferramenta | Atalho | Como usar |
| --- | --- | --- |
| Selecionar | Alt + V | Clique em um elemento ou arraste-o para mover. Arraste em área vazia para selecionar vários. |
| Retângulo | Alt + S | Arraste entre dois cantos. |
| Círculo | Alt + C | Arraste de um canto ao outro para desenhar um círculo. |
| Seta | Alt + A | Arraste da origem até a ponta. Solte perto de uma forma para conectá-la. |
| Texto | Alt + T | Clique e digite. Enter ou um clique fora confirma, Shift + Enter quebra a linha e Esc cancela. |
| Nota adesiva | Alt + N | Clique para inserir e digite. Em Selecionar, um clique na nota edita e arrastar move. |

A lista completa fica em **Ações do quadro → Ajuda e personalização**, onde também é possível ocultar ferramentas. Pressione **/** para buscar uma ferramenta pelo nome.

**Navegação e zoom**

- As réguas superior e esquerda indicam coordenadas em unidades da lousa. A escala acompanha o zoom e o deslocamento. Elas não aparecem nas exportações.
- Gire a roda do mouse sobre o quadro para ampliar ou reduzir: o ponto sob o cursor fica fixo e, no trackpad, o zoom é contínuo.
- Os botões **−** e **+** e os atalhos **Ctrl + =** / **Ctrl + −** mudam o zoom em passos de 25% mantendo o centro da tela. Clique na porcentagem para voltar a 100%. O zoom vai de 1% a 500%.
- Para mover a visualização, use a ferramenta **Mão** ou segure **Ctrl** e arraste. Em telas sensíveis ao toque, use dois dedos para ampliar, reduzir e mover a visualização. A rejeição da palma impede que toques avulsos desenhem, sem desativar a pinça.
- Zoom, posição, cor de fundo e padrão (grade, linhas pautadas ou liso) ficam salvos para cada quadro neste navegador. As linhas pautadas acompanham o zoom, com espaçamento de 32 unidades e limite visual mínimo para legibilidade. Grade e linhas são guias de edição, não entram nas exportações.

**Seleção e edição**

- **Delete** apaga a seleção. As setas movem os elementos selecionados (Shift move 10 px); uma sequência de setas é desfeita de uma vez. Com o foco em um botão, as setas continuam servindo para navegar.
- **Ctrl + A** seleciona tudo, **Ctrl + D** duplica, **Ctrl + G** agrupa e **Ctrl + Shift + G** desagrupa. **Ctrl + C** e **Ctrl + V** copiam e colam elementos.
- **Ctrl + Z** desfaz e **Ctrl + Y** ou **Ctrl + Shift + Z** refaz.
- O botão direito abre as opções de alinhamento e ordem. A alça de rotação gira o elemento, e Shift ao redimensionar mantém a proporção.
- Textos têm cor, fonte, tamanho, negrito e formatação por trecho (cor e marca-texto). Notas podem virar lista de tarefas e ter formato (retângulo, arredondado, oval ou balão) em **Opções da nota**. Selecione a nota e puxe as laterais ou os cantos para mudar largura e altura.
- **Inserir imagem** aceita PNG, JPEG ou WebP de até 5 MB. Em **Objetos e camadas** é possível recortar imagens, bloquear e ordenar elementos.
- **F** liga o modo foco e **Esc** sai dele. O botão de tema alterna o fundo claro e escuro, que também vale para a exportação PNG.

**Tools e apresentação**

O botão **Tools** reúne o modelo de nota adesiva, alinhamento (livre, grade ou guias), laser, cortina, holofote, temporizador, calculadora e medidas. Salve áreas visíveis como **Páginas** para apresentar e navegar pelas setas. As páginas ficam neste navegador e não entram no JSON nem no servidor.

**PDF**

- **Ações do quadro → Importar PDF** transforma cada página em uma imagem bloqueada para anotar por cima. Texto selecionável e links são descartados. A importação é desfeita em uma etapa.
- Em **Tools**, exporte o quadro inteiro ou as páginas salvas em PDF (imagens rasterizadas).

## Quadros, versões e backups

- Use **Novo quadro** para criar um quadro em branco, a partir de um modelo (Dev ou QA) ou importando um arquivo JSON. O arquivo importado tem prioridade sobre o modelo. Nomes no formato **Projeto / Nome** agrupam os quadros por projeto.
- Em **Meus quadros**, alterne entre os quadros. Em **Novo quadro → Biblioteca e lixeira**, renomeie, duplique, recupere da lixeira ou exclua definitivamente.
- Até cinco versões anteriores de cada quadro são guardadas, com intervalo mínimo de um minuto.
- **Ações do quadro → Exportar** baixa o quadro em JSON (editável) ou PNG. **Baixar todos os quadros ativos** gera um único arquivo; quadros que não podem ser restaurados são ignorados e listados pelo nome.
- Em navegadores com suporte (Chrome e Edge), escolha um arquivo para o **backup automático**: ele é atualizado após uma pausa nas edições enquanto a página estiver aberta. O navegador também guarda até três cópias internas, no máximo uma a cada 10 minutos.
- O texto em edição é recuperado se a aba for recarregada.

Os dados locais ficam no IndexedDB. O app pede ao navegador armazenamento persistente, mas o Safari e a limpeza de dados do site ainda podem apagá-los: exporte cópias com frequência, principalmente no iPad e no iPhone.

## Modo servidor (acesso de outros computadores)

O servidor serve o build e salva os quadros em SQLite, protegido por usuário e senha (autenticação Basic).

```powershell
npm ci
npm run build
$env:BBOARD_USER = 'seu-usuario'
$env:BBOARD_PASSWORD = Read-Host 'Defina uma senha forte' -MaskInput
npm start
```

Abra http://127.0.0.1:5173. Variáveis disponíveis:

| Variável | Padrão | Uso |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Endereço de escuta. Fora do loopback o servidor avisa que a senha trafega sem criptografia. |
| `PORT` | `5173` | Porta. É a mesma do `npm run dev`: não rode os dois ao mesmo tempo. |
| `BBOARD_DB` | `bboard.sqlite` (ou `whiteboard.sqlite` existente) | Caminho do banco. Use um local persistente e faça backup dele. |
| `TRUST_PROXY` | desligado | Com `1`, usa `X-Forwarded-For` para limitar tentativas de login por cliente e envia HSTS quando o proxy informa HTTPS. Ative somente atrás de um proxy reverso confiável. |

As antigas variáveis `WHITEBOARD_USER`, `WHITEBOARD_PASSWORD` e `WHITEBOARD_DB` continuam aceitas como alternativa. Os identificadores internos do IndexedDB, das preferências e das sessões foram mantidos para preservar dados. Não renomeie o banco antigo sem fazer backup.

Para acesso externo, mantenha uma única instância e publique-a atrás de um proxy reverso com **HTTPS**. Após 20 senhas erradas em um minuto, o endereço é bloqueado temporariamente.

Para levar um quadro local ao servidor, exporte o JSON no navegador onde ele foi criado e selecione o arquivo em **Novo quadro** no servidor. Espere aparecer **Salvo no servidor** antes de fechar a página. Se duas abas alterarem o mesmo quadro, a versão mais recente no servidor é preservada e a outra aba é avisada.

## Publicar na Vercel

Use o preset Vite, Node 24, `npm run build` e o diretório de saída `dist`. A publicação é estática (modo local, sem o servidor SQLite) e já inclui cabeçalhos de segurança e cache dos arquivos em `vercel.json`. O build gera um service worker: abra o site online, aguarde a instalação e reabra no mesmo endereço antes de usar offline.

Cada domínio tem armazenamento separado. Use sempre o mesmo domínio de produção e exporte os quadros antes de trocar de endereço.

## Verificar

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Os testes unitários cobrem geometria, validação, histórico, biblioteca, backups e a API do servidor. Os testes de navegador cobrem desenho, edição, seleção, zoom, notas, PDF e recuperação após recarregar. O GitHub Actions executa todas as verificações em pushes e pull requests.

## Auditoria técnica

Veja [AUDITORIA.md](AUDITORIA.md) para as alterações, os testes e os cuidados de migração.
