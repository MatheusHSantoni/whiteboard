import { createRoot } from "react-dom/client";
import App from "./App";

const elementoRoot = document.getElementById("root");

if (elementoRoot) {
  const root = createRoot(elementoRoot);
  root.render(<App />);
}

if (import.meta.env.PROD && "serviceWorker" in navigator &&
    !document.querySelector('meta[name="whiteboard-storage"][content="server"]')) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) =>
      console.warn("Modo offline indisponível.", error));
  });
}
