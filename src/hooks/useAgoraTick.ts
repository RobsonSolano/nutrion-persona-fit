import { useEffect, useState } from 'react';

/**
 * Re-renderiza o componente a cada 1 s e devolve Date.now() do render. O horário é lido no
 * render (e não guardado no estado) para que um render vindo de fora (ex.: sessão nova do GPS)
 * também use a hora atual, e não a do último tique.
 */
export function useAgoraTick(): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return Date.now();
}
