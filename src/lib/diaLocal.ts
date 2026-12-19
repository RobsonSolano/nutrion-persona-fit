/** Data no fuso local do aparelho como 'AAAA-MM-DD' (hoje, se não vier data). */
export function diaLocalIso(d: Date = new Date()): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Soma `delta` dias a um 'AAAA-MM-DD' (no calendário local). */
export function somarDias(diaIso: string, delta: number): string {
  const [a, m, d] = diaIso.split('-').map(Number);
  return diaLocalIso(new Date(a, m - 1, d + delta, 12, 0, 0));
}
