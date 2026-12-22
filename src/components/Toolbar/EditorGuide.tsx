import { useState, type RefObject } from "react";
import type { Tool } from "../../types/shapes";
import "./editorGuide.css";

const demos = [
  ["Notas", "Clique na nota para escrever. Shift + Enter cria uma linha. Ajuste a largura e transforme o texto em tarefas no painel de propriedades."],
  ["Desenho", "No lápis, ative Reconhecer formas. Desenhe um círculo, um retângulo ou uma linha e solte para ajustar o contorno."],
  ["Seleção", "Arraste na área vazia para selecionar vários itens. Use Ctrl + G para agrupar e Ctrl + Shift + G para separar. Arraste a alça superior para girar um objeto."],
  ["Aula", "Em Tools, ative o ponteiro laser. O rastro acompanha seus movimentos. Esc encerra a apresentação. Em Páginas, salve áreas para navegar pelas setas."],
];

function Example({ index }: { index: number }) {
  return <svg className="guide-demo" aria-hidden="true" viewBox="0 0 320 108" fill="none" strokeWidth="2">
    {index === 0 && <>
      <rect x="104" y="10" width="112" height="88" rx="5" fill="#ffeb95"/>
      <path className="demo-line" pathLength="1" stroke="#564923" d="M120 30h80m-80 16h70m-70 16h78m-78 16h50"/>
    </>}
    {index === 1 && <>
      <path stroke="#94a3b8" strokeDasharray="4 4" d="M160 16Q198 15 201 54Q196 95 161 93Q118 95 120 52Q124 13 160 16Z"/>
      <circle className="demo-line" pathLength="1" cx="160" cy="54" r="38" stroke="#2563eb" strokeWidth="3"/>
    </>}
    {index === 2 && <>
      <rect x="96" y="33" width="54" height="40" fill="#c4d9ff" stroke="#2563eb"/>
      <circle cx="198" cy="53" r="22" fill="#baf2d8" stroke="#078477"/>
      <rect className="demo-box" x="76" y="17" width="168" height="74" stroke="#2563eb" fill="#2563eb18"/>
    </>}
    {index === 3 && <>
      <path d="M82 30h156M82 50h120M82 70h150" stroke="#94a3b8" strokeWidth="5"/>
      <circle className="demo-laser" cx="90" cy="60" r="6" fill="#ed1239" stroke="#fff"/>
    </>}
  </svg>;
}

export function EditorGuide({ dialog, tools, hidden, customize }: {
  dialog: RefObject<HTMLDialogElement | null>;
  tools: readonly { id: Tool; label: string; key: string }[];
  hidden: Tool[];
  customize: (tools: Tool[]) => void;
}) {
  const [topic, setTopic] = useState(0);
  return <dialog ref={dialog} aria-labelledby="guide-title" className="editor-guide">
    <header><h2 id="guide-title">Ajuda e personalização</h2>
      <button type="button" onClick={() => dialog.current?.close()}>Fechar</button>
    </header>
    <div className="guide-topics">
      {demos.map(([name], index) => <button type="button" key={name} aria-pressed={topic === index}
        onClick={() => setTopic(index)}>{name}</button>)}
    </div>
    <Example key={topic} index={topic} />
    <p aria-live="polite">{demos[topic][1]}</p>
    <details>
      <summary>Personalizar barra de ferramentas</summary>
      <p>Escolha os ícones da barra. As ferramentas ocultas continuam disponíveis em Atalhos e na busca.</p>
      <div className="guide-options">
        {tools.map(({ id, label, key }) => <label key={id}>
          <input type="checkbox" checked={!hidden.includes(id)} disabled={id === "select"}
            onChange={event => customize(event.target.checked ? hidden.filter(item => item !== id) : [...hidden, id])}/>
          {label} <kbd>Alt + {key}</kbd>
        </label>)}
      </div>
      <button type="button" onClick={() => customize([])}>Restaurar barra</button>
    </details>
    <details>
      <summary>Caneta, toque e arquivos</summary>
      <p>Junte ou afaste dois dedos para alterar o zoom. Com a rejeição de palma ativada, use a caneta para desenhar e a mão para mover.</p>
      <p>Importar PDF insere cada página como uma imagem bloqueada para anotar por cima. Desbloqueie em Objetos e camadas para movê-la. Exporte em JSON para continuar editando.</p>
    </details>
  </dialog>;
}
