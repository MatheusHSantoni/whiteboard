import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { DEFAULT_DRAWING_COLOR, MAX_TEXT_LENGTH, type TextMark } from "../../types/shapes";

import { continueList, formatList } from "./textLists";
import { completedChecklistRanges } from "../../utils/checklist";

const highlights = [
  { name: "Amarelo", color: "#fff176" },
  { name: "Verde", color: "#a5d6a7" },
  { name: "Rosa", color: "#f8bbd0" },
  { name: "Azul", color: "#90caf9" },
];

type InlineTextEditorProps = {
  initialText: string;
  initialBold?: boolean;
  dark: boolean;
  initialMarks: TextMark[];
  style: CSSProperties;
  onCommit: (text: string, marks: TextMark[], bold?: boolean) => void;
  onCancel: () => void;
  onNoteHeight?: (height: number) => void;
  onDraft: (text: string, marks: TextMark[], bold?: boolean) => void;
};

function updateMarks(previous: string, next: string, marks: TextMark[]) {
  let start = 0;
  while (start < previous.length && start < next.length && previous[start] === next[start]) start++;

  let previousEnd = previous.length;
  let nextEnd = next.length;
  while (previousEnd > start && nextEnd > start && previous[previousEnd - 1] === next[nextEnd - 1]) {
    previousEnd--;
    nextEnd--;
  }

  return marks.flatMap((mark) => {
    if (mark.index < start) return [mark];
    if (mark.index >= previousEnd) return [{ ...mark, index: mark.index + nextEnd - previousEnd }];
    return [];
  });
}

export default function InlineTextEditor({ initialText, initialBold, initialMarks, dark, style, onCommit, onCancel, onNoteHeight, onDraft }: InlineTextEditorProps) {
  const [text, setText] = useState(initialText);
  const [marks, setMarks] = useState(initialMarks);
  const [bold, setBold] = useState(initialBold);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const editor = useRef<HTMLTextAreaElement>(null);
  const focused = useRef(false);
  useLayoutEffect(() => {
    onDraft(text, marks, bold);
  }, [text, marks, bold, onDraft]);
  useLayoutEffect(() => {
    const field = editor.current;
    if (!onNoteHeight || !field) return;
    field.style.height = "auto";
    const height = Math.max(field.scrollHeight, field.previousElementSibling?.scrollHeight ?? 0);
    field.style.height = height + "px";
    const viewport = field.parentElement;
    if (viewport && field.selectionStart === text.length) viewport.scrollTop = viewport.scrollHeight;
    onNoteHeight(text ? height : 0);
  }, [text, bold, marks, onNoteHeight, style.maxHeight]);
  const formatBar = useRef<HTMLDivElement>(null);
  const hasSelection = selection.start < selection.end;
  useLayoutEffect(() => {
    const bar = formatBar.current;
    const field = editor.current;
    if (!bar || !field) return;
    // A camada superior mantém os botões fora da transformação de zoom do quadro.
    bar.showPopover();
    const viewport = window.visualViewport;
    function position() {
      if (!bar || !field) return;
      const gap = 8;
      const left = (viewport?.offsetLeft ?? 0) + gap;
      const top = (viewport?.offsetTop ?? 0) + gap;
      const width = (viewport?.width ?? window.innerWidth) - 2 * gap;
      const height = (viewport?.height ?? window.innerHeight) - 2 * gap;
      bar.style.maxWidth = width + "px";
      bar.style.maxHeight = height + "px";
      const rect = field.getBoundingClientRect();
      const lastY = top + height - bar.offsetHeight;
      const below = rect.bottom + gap;
      const above = rect.top - bar.offsetHeight - gap;
      const y = below <= lastY - 68 || above < top ? below : above;
      bar.style.left = Math.max(left, Math.min(rect.left, left + width - bar.offsetWidth)) + "px";
      bar.style.top = Math.max(top, Math.min(y, lastY)) + "px";
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(field);
    observer.observe(bar);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      observer.disconnect();
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
      if (bar.isConnected) bar.hidePopover();
    };
  }, [hasSelection, style.left, style.top, style.transform]);
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);
  useLayoutEffect(() => {
    const range = pendingSelection.current;
    if (!range) return;
    pendingSelection.current = null;
    editor.current?.setSelectionRange(range.start, range.end);
  }, [text]);

  const styles = new Map(marks.map((mark) => [mark.index, mark]));
  const completed = completedChecklistRanges(text);

  function applyListEdit(result: NonNullable<ReturnType<typeof formatList>>) {
    const range = { start: result.start, end: result.end };
    pendingSelection.current = range;
    setSelection(range);
    setMarks(result.marks);
    setText(result.text);
  }

  /** Aplica `patch` aos caracteres de start a end, descartando marcas que ficaram vazias. */
  function patchMarks(start: number, end: number, patch: Partial<Omit<TextMark, "index">>) {
    const next = new Map(styles);
    for (let index = start; index < end; index++) {
      const mark = { ...next.get(index), index, ...patch };
      if (mark.color || mark.highlight || mark.bold !== undefined) next.set(index, mark);
      else next.delete(index);
    }
    setMarks([...next.values()].sort((left, right) => left.index - right.index));
  }

  function format(property: "color" | "highlight", value?: string) {
    patchMarks(selection.start, selection.end, { [property]: value });
  }

  function commit() {
    const content = text.trim();
    const start = text.length - text.trimStart().length;
    onCommit(content, marks
      .filter(({ index }) => index >= start && index < start + content.length)
      .map((mark) => ({ ...mark, index: mark.index - start })), bold);
  }

  function toggleBold(start: number, end: number) {
    if (start === end) {
      setBold((current) => !current);
      return;
    }
    const base = Boolean(bold);
    const indexes = Array.from({ length: end - start }, (_, offset) => start + offset);
    const enabled = !indexes.every((index) => styles.get(index)?.bold ?? base);
    patchMarks(start, end, { bold: enabled === base ? undefined : enabled });
  }

  return (
    <div
      className="inline-text-editor"
      style={{ ...style, fontWeight: bold ? "bold" : "normal" }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) commit();
      }}
    >
      <div className="text-editor-preview" aria-hidden="true">
        {Array.from(text).reduce<{ index: number; nodes: React.ReactNode[] }>((result, char) => {
          const mark = styles.get(result.index);
          const struck = completed.some(({ start, end }) => result.index >= start && result.index < end);
          result.nodes.push(mark || struck
            ? <span key={result.index} style={{
              color: dark ? undefined : mark?.color,
              backgroundColor: dark && mark?.highlight ? `${mark.highlight}66` : mark?.highlight,
              textDecoration: struck ? "line-through" : undefined,
              fontWeight: mark?.bold === undefined ? undefined : mark.bold ? "bold" : "normal",
            }}>{char}</span>
            : char);
          result.index += char.length;
          return result;
        }, { index: 0, nodes: [] }).nodes}
      </div>
      <textarea
        ref={editor}
        className="text-editor"
        style={onNoteHeight ? { caretColor: dark ? "#fff" : "#293452" } : undefined}
        aria-label="Texto do elemento"
        autoFocus
        rows={1}
        maxLength={MAX_TEXT_LENGTH}
        value={text}
        onFocus={(event) => {
          // Só no primeiro foco: voltar da barra de formatação deve manter o trecho selecionado.
          if (focused.current) return;
          focused.current = true;
          event.currentTarget.setSelectionRange(text.length, text.length);
        }}
        onSelect={(event) => setSelection({
          start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd,
        })}
        onChange={(event) => {
          const next = event.target.value;
          setMarks(updateMarks(text, next, marks));
          setText(next);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey &&
              event.key.toLowerCase() === "b") {
            event.preventDefault();
            if (!event.repeat) {
              const { selectionStart, selectionEnd } = event.currentTarget;
              toggleBold(selectionStart, selectionEnd);
            }
            return;
          }
          if (event.ctrlKey && event.shiftKey && !event.altKey && /^Digit[789]$/.test(event.code)) {
            event.preventDefault();
            const { selectionStart, selectionEnd } = event.currentTarget;
            const result = formatList(event.code, text, marks, selectionStart, selectionEnd);
            if (result) applyListEdit(result);
            return;
          }
          if (event.key === "Enter" && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
            const { selectionStart, selectionEnd } = event.currentTarget;
            const result = continueList(text, marks, selectionStart, selectionEnd);
            if (result) {
              event.preventDefault();
              applyListEdit(result);
            }
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          } else if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
      {hasSelection && (
        <div ref={formatBar} popover="manual" className="text-format" role="group" aria-label="Formatar trecho"
          style={{ position: "fixed", inset: "auto", margin: 0, width: "max-content", overflow: "auto",
            cursor: "auto", color: "#293452", boxShadow: "0 4px 16px #29345220" }}>
          <label>
            Cor do trecho
            <input
              type="color"
              value={styles.get(selection.start)?.color ?? DEFAULT_DRAWING_COLOR}
              onChange={(event) => format("color", event.currentTarget.value)}
            />
          </label>
          {highlights.map(({ name, color }) => (
            <button
              key={color}
              type="button"
              style={{ backgroundColor: color }}
              aria-label={`Marca-texto ${name.toLowerCase()}`}
              title={`Marca-texto ${name.toLowerCase()}`}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => format("highlight", color)}
            />
          ))}
          <button
            type="button"
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => format("highlight")}
          >Remover marca</button>
          <button type="button" onClick={commit}>Concluir</button>
        </div>
      )}
    </div>
  );
}
