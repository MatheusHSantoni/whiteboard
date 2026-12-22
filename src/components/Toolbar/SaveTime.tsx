import { useEffect, useRef, useState } from "react";

export default function SaveTime({ dirty }: { dirty: boolean }) {
  const pending = useRef(false);
  const [time, setTime] = useState("");
  useEffect(() => {
    if (pending.current && !dirty) {
      setTime(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
    }
    pending.current = dirty;
  }, [dirty]);
  return !dirty && time ? <time className="save-time" title="Último salvamento nesta sessão">{time}</time> : null;
}
