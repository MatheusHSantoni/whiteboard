import { Text } from "konva/lib/shapes/Text.js";
import { DEFAULT_FONT_SIZE, FONTS, type Shape } from "../types/shapes";

type Paper = Extract<Shape, { type: "rectangle" }>;
type Label = Extract<Shape, { type: "text" }>;
export type StickyNote = { paper: Paper; label: Label; placeholder: boolean };
export const NOTE_PROMPT = "Minha nota";

// Antes do campo sticky, apenas a geometria e a paleta distinguiam os dois modelos.
export function stickyNotes(shapes: Shape[]) {
  const groups = new Map<string, Shape[]>();
  const notes = new Map<string, StickyNote>();
  for (const shape of shapes) {
    const key = shape.noteId ?? shape.groupId;
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(shape);
    else groups.set(key, [shape]);
  }
  for (const group of groups.values()) {
    if (group.length !== 2) continue;
    const paper = group.find(item => item.type === "rectangle");
    const label = group.find(item => item.type === "text");
    if (!paper || !label || paper.diamond) continue;
    const template = paper.width === 192 && paper.fillColor === "#ffeb95" && label.width === 164;
    const free = paper.width === 220 && label.width === 196 &&
      (paper.fillColor === "#fff2a6" || paper.fillColor === "#624c13");
    if (!paper.sticky && !template && !free) continue;
    const placeholder = paper.sticky === "placeholder" || (!paper.sticky && template && label.text === NOTE_PROMPT);
    const note = { paper, label, placeholder };
    notes.set(paper.id, note);
    notes.set(label.id, note);
  }
  return notes;
}

// A identidade do papel e do texto sobrevive ao agrupamento com outros itens.
export function regroup(shapes: Shape[], selected: Set<string>, groupId?: string) {
  const notes = stickyNotes(shapes);
  return shapes.map(shape => {
    if (!selected.has(shape.id) || shape.locked) return shape;
    const note = notes.get(shape.id);
    if (!note) return { ...shape, groupId };
    const noteId = note.paper.noteId ?? note.paper.id;
    return { ...shape, noteId, groupId: groupId ?? noteId };
  });
}

export function includeNoteParts(shapes: Shape[], ids: string[]) {
  const removed = new Set(ids);
  if (!ids.length) return removed;
  const notes = stickyNotes(shapes);
  for (const id of ids) {
    const note = notes.get(id);
    if (!note) continue;
    if (note.label.locked || note.paper.locked) {
      removed.delete(note.paper.id);
      removed.delete(note.label.id);
    } else {
      removed.add(note.paper.id);
      removed.add(note.label.id);
    }
  }
  return removed;
}

export function noteHeight(paper: Paper, textY: number, contentHeight: number) {
  return Math.max(96, Math.ceil(contentHeight + 2 * (textY - paper.y)));
}

// Use o mesmo motor de quebra de linhas do quadro, inclusive para palavras longas.
export function fitNote(paper: Paper, label: Label): Paper {
  const node = new Text({
    text: label.text, width: label.width, padding: 4,
    fontFamily: FONTS[label.font ?? "system"].stack,
    fontSize: label.fontSize ?? DEFAULT_FONT_SIZE,
    fontStyle: label.bold ? "bold" : "normal",
  });
  const height = noteHeight(paper, label.y, node.height());
  node.destroy();
  return { ...paper, height, sticky: "written" };
}
