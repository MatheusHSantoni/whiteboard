# Whiteboard

## Área de trabalho

Use **F** para entrar ou sair do modo foco, **Esc** para sair e **/** para buscar uma ferramenta pelo nome. No computador, a barra vertical fica à esquerda e as propriedades aparecem à direita. A alternância de tema muda também o fundo da lousa e da exportação PNG.

Em **Novo quadro**, escolha o modelo em branco, Dev ou QA. O arquivo importado tem prioridade sobre o modelo. Projetos usam o formato **Projeto / Nome** no seletor. Para mudar um quadro de projeto, renomeie-o nesse formato.

## Uso pessoal na Vercel

Use o preset Vite, Node 24, `npm run build` e o diretório de saída `dist`. A publicação estática funciona sem configurar o servidor SQLite. O build gera o service worker com os arquivos da interface. Abra o site online, aguarde a instalação e reabra no mesmo endereço antes de testar offline. A opção de instalar o aplicativo depende do navegador.

Os quadros ficam no IndexedDB do perfil e da origem do site. Um domínio de preview, outro navegador ou outro computador têm armazenamento separado. Use sempre o mesmo domínio de produção. Antes de trocar de endereço ou limpar dados do site, exporte seus desenhos.

Em **Novo quadro → Gerenciar quadros e backups**, renomeie ou duplique o quadro ativo, recupere itens da lixeira e baixe uma cópia JSON dos quadros ativos. A restauração cria cópias com novos identificadores. O limite por arquivo importado é 50 MiB. Para importar apenas um quadro use o campo de arquivo de **Novo quadro**.

Em navegadores compatíveis, escolha um arquivo dedicado para o backup automático. Ele é substituído após uma pausa nas edições, enquanto a página estiver aberta. Aguarde a confirmação antes de sair e reative ao abrir outra sessão. Guarde cópias datadas separadamente. Lixeira e preferências visuais ficam fora do backup.

Use Ctrl+A para selecionar tudo, Ctrl+D para duplicar, Ctrl+G para agrupar e Ctrl+Shift+G para desagrupar. O botão direito abre opções de alinhamento e ordem de desenho. O zoom vai de 10% a 500%.

Quadro branco digital local para criar retângulos, círculos, setas e anotações. A versão 0.1 usa React, TypeScript, Vite, React Konva e IndexedDB.

## Recursos da branch de evolução

- **Novo quadro → Biblioteca e lixeira** organiza, duplica e recupera quadros. Até cinco versões anteriores são guardadas no mesmo armazenamento, com intervalo mínimo de um minuto. Exporte também o JSON para manter uma cópia independente.
- **Ações do quadro → Objetos e camadas** permite buscar, selecionar, ordenar, bloquear, agrupar, recortar imagens e girar elementos em passos de 90°. Use as setas para mover e Ctrl+D para duplicar.
- **Tools** oferece modelos, régua em unidades do quadro, alinhamento, minimapa, laser, temporizador e PDF. Salve áreas como páginas no navegador atual. O JSON e a sincronização do servidor guardam os desenhos, sem a lista de áreas. Na apresentação, navegue pelas setas e saia com Esc. O PDF contém imagens rasterizadas.
- Importação limitada a 50 MiB e 100 mil elementos. O servidor exige revisão na exclusão. Para publicação, configure HTTPS e controle por IP no proxy. O limite interno de 20 recusas por minuto usa o endereço da conexão direta, que pode ser compartilhado pelo proxy.

## Executar

Requer Node.js 24 ou superior.

```sh
npm ci
npm run dev
```

Abra http://127.0.0.1:5173. Use o mesmo endereço, porta e perfil do navegador para recuperar o quadro salvo.

## Usar o quadro

| Ferramenta | Atalho | Como usar |
| --- | --- | --- |
| Selecionar | Alt + V | Clique em um elemento ou arraste-o para mover. |
| Retângulo | Alt + S | Arraste entre dois cantos para definir largura e altura. |
| Círculo | Alt + C | Clique no centro e arraste para definir o raio. |
| Seta | Alt + A | Arraste da origem até a ponta. |
| Texto | Alt + T | Clique onde quer escrever e digite. Enter ou um clique fora confirma. Shift + Enter quebra a linha e Esc cancela. |

Para formatar um elemento já desenhado, use **Selecionar** e clique nele. A barra mantém os controles visíveis e habilita os que se aplicam ao elemento selecionado. Retângulos e círculos têm cores separadas para contorno e preenchimento, e textos têm cor, fonte e tamanho. Ao escolher uma ferramenta de desenho, os ajustes valem para os próximos elementos.

Segure **Ctrl** e arraste com o botão esquerdo do mouse para mover a visualização do Board.

Pressione **Delete** para apagar o elemento selecionado ou ative **Borracha** e clique no que deseja apagar. Os botões **−** e **+** ajustam o zoom. Clique na porcentagem para voltar a 100%.

Use **Inserir imagem** para abrir um arquivo PNG, JPEG ou WebP de até 5 MB. Selecione a imagem e arraste a alça no canto para redimensionar. Para curvar uma seta, selecione-o e arraste seu ponto de controle.

No modo local, o Whiteboard salva automaticamente no navegador. Use **Novo Board** para criar ou importar um Board e **Meus Boards** para alternar entre eles. O desenho salvo antes dessa atualização aparece como **Board principal**. Use **Exportar Board** para baixar um arquivo editável com as formas, os textos e as imagens. Limpar os dados do site remove os Boards locais.

## Acessar os Boards em outros computadores

O modo servidor usa uma conta pessoal configurada pelo administrador e salva os Boards automaticamente em um banco SQLite. Com Node.js 24 ou superior, execute na raiz do projeto:

```powershell
npm ci
npm run build
$env:WHITEBOARD_USER = 'seu-usuario'
$env:WHITEBOARD_PASSWORD = Read-Host 'Defina uma senha forte' -MaskInput
npm start
```

Abra http://127.0.0.1:5173 para testar no servidor. Para acessar de outros computadores, mantenha uma única instância em um servidor acessível por eles, publique pelo mesmo endereço HTTPS com um proxy reverso e entre com as mesmas credenciais no navegador. O processo escuta em 127.0.0.1 por padrão. Configure `HOST` e `PORT` conforme a rede do proxy. Use um caminho persistente em `WHITEBOARD_DB` (padrão `whiteboard.sqlite`) e faça backup desse banco.

Crie um Board com **Novo Board** e abra qualquer Board salvo em **Meus Boards**. Para levar o desenho já existente ao servidor, abra o aplicativo no mesmo endereço e perfil em que desenhou, clique em **Exportar Board** e selecione o arquivo ao criar um Board no servidor.

Espere aparecer **Salvo no servidor** antes de fechar a página ou continuar em outro computador. Se duas abas alterarem o mesmo Board, a versão mais recente no servidor é preservada. A aba que receber o aviso pode exportar suas alterações e importar o arquivo em um novo Board.

Para excluir um Board, selecione-o em **Meus Boards**, clique em **Excluir Board** e confira o nome antes de confirmar.

## Verificar

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Os testes unitários cobrem geometria, validação e persistência. O teste de navegador cobre desenho, movimento e recuperação após recarregar. O GitHub Actions executa as verificações em pushes e pull requests.
