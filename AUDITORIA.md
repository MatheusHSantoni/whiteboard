# Bboard — auditoria técnica

## Escopo

Revisão da versão fornecida em `whiteboard.zip`, com migração da identidade para Bboard, correção de navegação por toque e adição do fundo pautado. As alterações foram feitas numa cópia; o arquivo original não foi modificado.

## Alterações e decisões

| Área | Alteração | Benefício |
| --- | --- | --- |
| Identidade | Título, marca, favicon, ícones PWA, manifesto, documentação e mensagens Bboard | Marca consistente |
| Código | `Whiteboard.tsx` → `BoardCanvas.tsx`; `useWhiteboard.ts` → `useBoard.ts` | Nomes coerentes com um editor visual |
| Responsabilidades | `boardView.ts`, `BoardAppearance.tsx` e `Brand.tsx` extraídos do editor | Lógica testável; menor acoplamento e repetição |
| Navegação | Toques amplos não são descartados pelo tamanho; pinça utiliza a mesma fórmula e os mesmos limites do zoom por roda; gestos de dois dedos bloqueiam a criação de formas até todos os dedos saírem | Melhor compatibilidade com tablets e menor chance de traços acidentais |
| Aparência | Grade, linhas pautadas e fundo liso são mutuamente exclusivos; preferência salva por quadro | Adequado para desenho e escrita |
| CSS | Regras do padrão da superfície concentradas em `App.css`; removida regra duplicada em `studio.css` | Evita conflitos de especificidade |
| Arquivos | Não foram incluídos `.git/`, `node_modules/`, `dist/`, `test-results/` nem relatórios gerados | ZIP menor, instalação reproduzível |
| PWA | Cache atualizado, incluindo o novo logotipo e limpeza de versões antigas do cache | Nova identidade disponível offline |
| Segurança | Compatibilidade com novos cabeçalhos e variáveis BBOARD; preservados autenticação, limites de requisição, controle de revisões e CSP | Mantém proteções existentes sem romper a migração |

O logotipo incluído é a primeira versão transparente produzida na conversa, otimizada para 512 px de largura; os ícones de 192 e 512 px foram gerados a partir dela. O emblema tem linhas delicadas, portanto pode ficar menos legível em tamanhos muito pequenos.

## Compatibilidade e dados

O identificador interno do IndexedDB (`whiteboard`), as chaves de preferências e os canais de sessão legados permanecem intencionalmente estáveis. Renomeá-los sem migração faria quadros antigos parecerem ausentes. O pacote npm usa `bboard` em minúsculas; a marca exibida e a pasta do projeto usam **Bboard**.

- No modo navegador, utilize o mesmo protocolo, endereço, porta e perfil utilizados anteriormente. Exporte os quadros importantes em JSON antes de atualizar.
- No modo servidor, preserve o banco SQLite existente. As variáveis `BBOARD_USER`, `BBOARD_PASSWORD` e `BBOARD_DB` são preferidas, mas a versão aceita os nomes `WHITEBOARD_*` antigos. Quando existe um `whiteboard.sqlite` no diretório e não há caminho configurado, o arquivo é reutilizado.
- A aparência de quadros antigos com grade ligada/desligada é migrada na leitura. Grade e linhas não compõem a exportação: são guias de edição.

## Validações

Executadas em Node.js 24, com a versão do TypeScript, Vite e demais dependências fixadas no arquivo de lock.

- `npm run typecheck`: aprovado.
- `npm run lint`: aprovado.
- `npm test`: 48 testes unitários aprovados, incluindo geometria, armazenamento, histórico, servidor, migração de preferências, pinça e pauta.
- `npm run test:e2e`: 36 testes aprovados em Chromium, incluindo multitoque com área de contato ampla e rejeição da palma ligada e desligada; simulação de pinças sucessivas; edição, seleção, exportação e persistência.
- `npm run build`: compilação de produção concluída.
- `npm audit`: nenhuma vulnerabilidade conhecida reportada para as dependências verificadas.
- Teste manual automatizado do build de produção: título, logo, pauta, registro do service worker e reabertura offline validados no Chromium.

## Limites e recomendações

- O teste de tablet foi simulado em Chromium; o comportamento específico do Safari/iPadOS e Apple Pencil ainda precisa ser confirmado em um iPad físico.
- Uma auditoria de dependências sem alertas não certifica ausência de vulnerabilidades. Para disponibilização externa, use HTTPS e revise a configuração do servidor; não exponha autenticação Basic em HTTP.
- A refatoração foi incremental para não quebrar funcionalidades já cobertas pelos testes. Arquivos de origem referenciados foram mantidos, assim como os testes, a licença da fonte incorporada, as configurações de CI e o lockfile.
- Não há histórico Git dentro do ZIP. Preserve o repositório e o banco originais caso deseje aplicar as alterações ao projeto existente.
