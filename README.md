# Whiteboard

## Área de trabalho

As réguas superior e esquerda indicam coordenadas em unidades da lousa. A escala acompanha o zoom e o deslocamento. Elas não aparecem nas exportações.

Use **F** para entrar ou sair do modo foco, **Esc** para sair e **/** para buscar uma ferramenta pelo nome. No computador, a barra vertical fica à esquerda e as propriedades aparecem à direita. A alternância de tema muda também o fundo da lousa e da exportação PNG.

Em **Novo quadro**, escolha o modelo em branco, Dev ou QA. O arquivo importado tem prioridade sobre o modelo. Projetos usam o formato **Projeto / Nome** no seletor. Para mudar um quadro de projeto, renomeie-o nesse formato.

## Uso pessoal na Vercel

Use o preset Vite, Node 24, `npm run build` e o diretório de saída `dist`. A publicação estática funciona sem configurar o servidor SQLite. O build gera o service worker com os arquivos da interface. Abra o site online, aguarde a instalação e reabra no mesmo endereço antes de testar offline. A opção de instalar o aplicativo depende do navegador.

Os quadros ficam no IndexedDB do perfil e da origem do site. Um domínio de preview, outro navegador ou outro computador têm armazenamento separado. Use sempre o mesmo domínio de produção. Antes de trocar de endereço ou limpar dados do site, exporte seus desenhos.

Em **Novo quadro → Gerenciar quadros e backups**, renomeie ou duplique o quadro ativo, recupere itens da lixeira e baixe uma cópia JSON dos quadros ativos. A restauração cria cópias com novos identificadores. O limite por arquivo importado é 50 MiB. Para importar apenas um quadro use o campo de arquivo de **Novo quadro**.

Em navegadores compatíveis, escolha um arquivo dedicado para o backup automático. Ele é substituído após uma pausa nas edições, enquanto a página estiver aberta. Aguarde a confirmação antes de sair e reative ao abrir outra sessão. Guarde cópias datadas separadamente. Lixeira e preferências visuais ficam fora do backup.

Use Ctrl+A para selecionar tudo, Ctrl+D para duplicar, Ctrl+G para agrupar e Ctrl+Shift+G para desagrupar. O botão direito abre opções de alinhamento e ordem de desenho. O zoom vai de 1% a 500%.

Quadro branco digital local para criar retângulos, círculos, setas e anotações. A versão 0.1 usa React, TypeScript, Vite, React Konva e IndexedDB.

## Recursos da branch de evolução

- **Novo quadro → Biblioteca e lixeira** organiza, duplica e recupera quadros. Até cinco versões anteriores são guardadas no mesmo armazenamento, com intervalo mínimo de um minuto. Exporte também o JSON para manter uma cópia independente.
- **Ações do quadro → Objetos e camadas** permite buscar, selecionar, ordenar, bloquear, agrupar, recortar imagens e girar elementos em passos de 90°. Use as setas para mover e Ctrl+D para duplicar.
- **Tools** oferece modelos, alinhamento, laser, temporizador e PDF. Salve áreas como páginas no navegador atual. O JSON e a sincronização do servidor guardam os desenhos, sem a lista de áreas. Na apresentação, navegue pelas setas e saia com Esc. O PDF contém imagens rasterizadas.
- Importação limitada a 50 MiB e 50 mil elementos. O servidor exige revisão na exclusão. Para publicação, configure HTTPS e controle por IP no proxy. O limite interno de 20 recusas por minuto usa o endereço da conexão direta, que pode ser compartilhado pelo proxy.

## Edição e apresentação

- Abra **Ações do quadro → Ajuda e personalização** para ver demonstrações e escolher ferramentas visíveis. As ferramentas ocultas continuam disponíveis pela busca e pelos atalhos.
- Use a pinça para ampliar ou reduzir. Com uma caneta digital, ative o modo exclusivo para reduzir marcas da palma da mão. O lápis oferece reconhecimento de formas e a borracha permite apagar parte do traço ou o traço inteiro.
- Na seleção, use a alça de rotação ou segure Shift ao redimensionar para manter a proporção. Há opções de tracejado, pontas de seta e cores favoritas. Ctrl+Z desfaz e Ctrl+Y ou Ctrl+Shift+Z refaz.
- Clique na nota para digitar. A altura acompanha o texto. Ajuste largura, cor do papel e fonte ou transforme a nota em lista de tarefas. Em telas pequenas, abra **Opções da nota** para duplicar ou personalizar.
- Em **Tools**, experimente o laser com rastro, a cortina, o holofote, o temporizador com som opcional, a calculadora. Use as miniaturas para navegar entre páginas.
- Em **Ações do quadro → Importar PDF**, cada página vira uma imagem bloqueada para anotar por cima. A conversão descarta o texto selecionável e os links. O arquivo de entrada e o quadro convertido precisam caber nos limites de importação. Desfaça a importação em uma etapa. Em **Tools**, exporte o quadro completo ou as páginas.

### Recuperação local

O rascunho de texto pertence à sessão da aba e pode ser recuperado após recarregar. Salve antes de fechar a aba. O histórico local de versões mostra prévias simplificadas. Ao ativar o backup automático em navegador compatível, confira o horário da última cópia e os avisos de espaço. As cópias locais podem ser perdidas se os dados do navegador forem apagados.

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
| Círculo | Alt + C | Arraste de um canto ao outro para desenhar um círculo. |
| Seta | Alt + A | Arraste da origem até a ponta. |
| Texto | Alt + T | Clique onde quer escrever e digite. Enter ou um clique fora confirma. Shift + Enter quebra a linha e Esc cancela. |
| Nota adesiva | Alt + N | Clique para inserir e digite. Em Selecionar, clique em qualquer parte da nota para editar ou arraste para movê-la. A altura acompanha o texto. |

Para formatar um elemento já desenhado, use **Selecionar** e clique nele. A barra mantém os controles visíveis e habilita os que se aplicam ao elemento selecionado. Retângulos e círculos têm cores separadas para contorno e preenchimento, e textos têm cor, fonte e tamanho. Ao escolher uma ferramenta de desenho, os ajustes valem para os próximos elementos.

Gire a roda do mouse sobre o quadro para cima para ampliar ou para baixo para reduzir. O zoom mantém o ponto sob o cursor. Segure **Ctrl** e arraste com o botão esquerdo do mouse para mover a visualização do Board.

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
