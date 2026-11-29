import { useRef, useState } from 'react';

export function useToast() {
  const [t, setT] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null);
  const timer = useRef<number>();
  const notify = (msg: string, kind: 'ok' | 'err' = 'ok') => {
    setT({ msg, kind });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setT(null), 3500);
  };
  const toast = t ? <div className={`toast ${t.kind}`} role="status">{t.msg}</div> : null;
  return { toast, notify };
}
