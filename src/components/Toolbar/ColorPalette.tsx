import { useEffect, useRef, useState } from "react";

const storageKey = "whiteboard:recent-colors";
const swatches = [
  "#293452", "#6350c6", "#2563eb", "#078477", "#ffffff",
  "#cd3250", "#e67118", "#f8c742", "#94ce78", "#b6a1ec",
];

function loadColors(key = storageKey): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(value)) return value.filter(color => /^#[\da-f]{6}$/i.test(color)).slice(0, 5);
  } catch { /* A paleta permanece disponível em memória. */ }
  return [];
}

export function useRecentColors() {
  const [colors, setColors] = useState(() => loadColors());
  const favoriteKey = "whiteboard:favorite-colors";
  const [favorites, setFavorites] = useState(() => loadColors(favoriteKey));
  function toggleFavorite(value: string) {
    const color = value.toLowerCase();
    const next = favorites.includes(color) ? favorites.filter(item => item !== color) : [color, ...favorites].slice(0, 5);
    setFavorites(next);
    try { localStorage.setItem(favoriteKey, JSON.stringify(next)); } catch { /* Preferência só em memória. */ }
  }
  const pending = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(pending.current), []);
  function remember(color: string) {
    // O seletor nativo dispara uma sequência de cores durante o arraste.
    clearTimeout(pending.current);
    pending.current = window.setTimeout(() => {
      const next = [color, ...colors.filter(item => item !== color)].slice(0, 5);
      setColors(next);
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Sem armazenamento local. */ }
    }, 200);
  }
  return { colors, remember, favorites, toggleFavorite };
}

type Picker = new () => { open(options: {signal: AbortSignal}): Promise<{sRGBHex: string}> };

export default function ColorPalette({ colors, value, onPick, favorites, toggleFavorite }: {
  favorites: string[];
  toggleFavorite: (color: string) => void;
  colors: string[];
  value: string;
  onPick: (color: string) => void;
}) {
  const picker = useRef<AbortController | null>(null);
  const [error, setError] = useState(false);
  const EyeDropper = (window as Window & { EyeDropper?: Picker }).EyeDropper;
  useEffect(() => () => picker.current?.abort(), []);

  async function sample() {
    if (!EyeDropper) return;
    const controller = new AbortController();
    picker.current = controller;
    setError(false);
    try {
      const { sRGBHex } = await new EyeDropper().open({ signal: controller.signal });
      if (!controller.signal.aborted) onPick(sRGBHex);
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) setError(true);
    }
  }

  function chip(color: string) {
    return (
      <button key={color} type="button" aria-label={`Usar cor ${color}`} title={color}
        aria-pressed={value.toLowerCase() === color} onClick={() => onPick(color)}>
        <span style={{backgroundColor: color}} />
      </button>
    );
  }

  return (
    <div className="color-picker">
      <button type="button" onClick={() => toggleFavorite(value)}
        aria-pressed={favorites.includes(value.toLowerCase())}>
        {favorites.includes(value.toLowerCase()) ? "★ Remover favorita" : "☆ Favoritar cor"}
      </button>
      {favorites.length > 0 && <div className="palette-row" role="group" aria-label="Cores favoritas">{favorites.map(chip)}</div>}
      <div className="palette-row" role="group" aria-label="Cores sugeridas">{swatches.map(chip)}</div>
      {colors.length > 0 && <>
        <span>Recentes</span>
        <div className="palette-row" role="group" aria-label="Cores recentes">{colors.map(chip)}</div>
      </>}
      {EyeDropper && <button type="button" onClick={sample}>
        <svg width="16" height="16" aria-hidden="true" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m10 6 8 8M12 8l5-5a3 3 0 0 1 4 4l-5 5M11 7l-8 9-1 6 6-1 9-8"/>
        </svg>
        Conta-gotas
      </button>}
      {error && <span role="alert">Não foi possível capturar a cor. Tente o seletor de cores.</span>}
    </div>
  );
}
