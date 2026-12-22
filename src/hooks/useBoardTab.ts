import { useEffect, useLayoutEffect, useRef, useState } from "react";

export function useBoardTab(boardKey: string, dirty: boolean) {
  const pending = useRef(dirty);
  useLayoutEffect(() => { pending.current = dirty; }, [dirty]);
  const [blocked, setBlocked] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [replacedAnother, setReplacedAnother] = useState(false);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("whiteboard:" + boardKey);
    const openedAt = performance.timeOrigin + performance.now();
    const id = crypto.randomUUID();
    let active = true;

    channel.onmessage = ({ data }) => {
      if (data?.type === "blocked" && data.id === id) {
        active = false;
        setBlocked(true);
        setReplaced(true);
      } else if (data?.type === "replaced" && data.id === id) {
        if (active) setReplacedAnother(true);
      } else if (data?.type === "opened" && active &&
          (data.openedAt > openedAt || (data.openedAt === openedAt && data.id > id))) {
        if (pending.current) {
          channel.postMessage({ type: "blocked", id: data.id });
          return;
        }
        active = false;
        setReplaced(true);
        channel.postMessage({ type: "replaced", id: data.id });
      }
    };
    channel.postMessage({ type: "opened", openedAt, id });
    return () => channel.close();
  }, [boardKey]);

  return { replaced, replacedAnother, blocked };
}
