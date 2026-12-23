// Formatação de exibição do cárdio em pt-BR (cards, detalhe, formulário).
// Lógica pura. Não usa toLocaleString/toLocaleDateString para data e número:
// o ICU do Hermes difere do Node, então tudo é montado com tabelas próprias.

export type CardioSplit = {
  km: number;
  duration_s: number;
  elevation_delta_m?: number | null;
};

export type FonteCalorias = 'estimated' | 'user' | null | undefined;

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const MESES = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez',
];

const RITMO_INVALIDO = '–\'––"';
const MAX_RITMO_S_KM = 3600;
const MS_DIA = 86_400_000;

export const valido = (n: number | null | undefined): n is number =>
  typeof n === 'number' && Number.isFinite(n);

export const dois = (n: number) => String(n).padStart(2, '0');

/** Hora local como "HH:MM". */
export const formatHora = (d: Date) => `${dois(d.getHours())}:${dois(d.getMinutes())}`;
export const virgula = (n: number, casas: number) => n.toFixed(casas).replace('.', ',');

/** 6500 → "6,50" (sem a unidade). */
export function formatDistanciaKmValor(metros: number | null | undefined): string {
  const m = valido(metros) && metros > 0 ? metros : 0;
  return virgula(m / 1000, 2);
}

/** 6500 → "6,50 km". */
export function formatDistanciaKm(metros: number | null | undefined): string {
  return `${formatDistanciaKmValor(metros)} km`;
}

/** 2400 → "40:00"; 3912 → "1:05:12". */
export function formatTempo(segundos: number | null | undefined): string {
  const total = valido(segundos) && segundos > 0 ? Math.floor(segundos) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${dois(m)}:${dois(s)}` : `${dois(m)}:${dois(s)}`;
}

function minSeg(segundos: number): string {
  const total = Math.round(segundos);
  return `${Math.floor(total / 60)}'${dois(total % 60)}"`;
}

/** 332 → `5'32"` (sem a unidade). Inválido, ≤ 0 ou > 1 h/km → `–'––"`. */
export function formatRitmoValor(segPorKm: number | null | undefined): string {
  if (!valido(segPorKm) || segPorKm <= 0 || segPorKm > MAX_RITMO_S_KM) {
    return RITMO_INVALIDO;
  }
  return minSeg(segPorKm);
}

/** 332 → `5'32"/km`. Inválido, ≤ 0 ou > 1 h/km → `–'––"/km`. */
export function formatRitmo(segPorKm: number | null | undefined): string {
  return `${formatRitmoValor(segPorKm)}/km`;
}

/** 6.75 m/s → "24,3" (sem a unidade). */
export function formatVelocidadeValor(mps: number | null | undefined): string {
  const v = valido(mps) && mps > 0 ? mps : 0;
  return virgula(v * 3.6, 1);
}

/** 6.75 m/s → "24,3 km/h". */
export function formatVelocidade(mps: number | null | undefined): string {
  return `${formatVelocidadeValor(mps)} km/h`;
}

/** 412.4 → "412" (sem a unidade nem o "≈"). */
export function formatKcalValor(kcal: number): string {
  return String(Math.round(valido(kcal) && kcal > 0 ? kcal : 0));
}

/** Estimada (ou sem fonte) → "≈ 412 kcal"; informada pela pessoa → "412 kcal". */
export function formatKcal(kcal: number, fonte: FonteCalorias): string {
  const valor = formatKcalValor(kcal);
  return fonte === 'user' ? `${valor} kcal` : `≈ ${valor} kcal`;
}

/** "6,50 km · 40:00 · ≈ 412 kcal", omitindo o que não existe. */
export function resumoCardio(c: {
  distance_m?: number | null;
  elapsed_s?: number | null;
  calories_kcal?: number | null;
  calories_source?: FonteCalorias;
}): string {
  const partes: string[] = [];
  if (valido(c.distance_m) && c.distance_m > 0) {
    partes.push(formatDistanciaKm(c.distance_m));
  }
  if (valido(c.elapsed_s) && c.elapsed_s > 0) partes.push(formatTempo(c.elapsed_s));
  if (valido(c.calories_kcal) && c.calories_kcal > 0) {
    partes.push(formatKcal(c.calories_kcal, c.calories_source));
  }
  return partes.join(' · ');
}

/** Dias corridos entre dois dias do calendário (a - b), pelos getters locais. */
function diasEntreUtc(ua: number, ub: number): number {
  return Math.round((ua - ub) / MS_DIA);
}

function diffDias(a: Date, b: Date): number {
  return diasEntreUtc(
    Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()),
    Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()),
  );
}

/** "Hoje · 07:30", "Ontem · 18:10", "Seg · 07:30" (até 6 dias), "12 dez", "12 dez 2025". */
export function quandoFoi(inicio: Date, agora: Date): string {
  const hora = formatHora(inicio);
  const dias = diffDias(agora, inicio);
  if (dias === 0) return `Hoje · ${hora}`;
  if (dias === 1) return `Ontem · ${hora}`;
  if (dias >= 2 && dias <= 6) return `${DIAS_SEMANA[inicio.getDay()]} · ${hora}`;
  const data = `${inicio.getDate()} ${MESES[inicio.getMonth()]}`;
  return inicio.getFullYear() === agora.getFullYear()
    ? data
    : `${data} ${inicio.getFullYear()}`;
}

/** Como `quandoFoi`, a partir de um ISO; data inválida → "". */
export function quandoFoiIso(iso: string, agora: Date): string {
  const inicio = new Date(iso);
  return Number.isNaN(inicio.getTime()) ? '' : quandoFoi(inicio, agora);
}

function partesIso(iso: string): { a: number; m: number; d: number } {
  const [a, m, d] = iso.split('-').map(Number);
  return { a, m, d };
}

/** "05 jan 2027" a partir de AAAA-MM-DD. */
export function rotuloData(iso: string): string {
  const { a, m, d } = partesIso(iso);
  return `${String(d).padStart(2, '0')} ${MESES[m - 1]} ${a}`;
}

/** Seletor de data: "Hoje, 19 dez", "Ontem, 18 dez", "Qui, 17 dez". Entradas AAAA-MM-DD. */
export function rotuloDia(diaIso: string, hojeIso: string): string {
  const dia = partesIso(diaIso);
  const hoje = partesIso(hojeIso);
  const ud = Date.UTC(dia.a, dia.m - 1, dia.d);
  const uh = Date.UTC(hoje.a, hoje.m - 1, hoje.d);
  const dias = diasEntreUtc(uh, ud);
  const data = `${dia.d} ${MESES[dia.m - 1]}`;
  if (dias === 0) return `Hoje, ${data}`;
  if (dias === 1) return `Ontem, ${data}`;
  return `${DIAS_SEMANA[new Date(ud).getUTCDay()]}, ${data}`;
}

/** { km: 1, duration_s: 331 } → { rotulo: "Km 1", tempo: `5'31"` }. */
export function formatSplit(split: CardioSplit): { rotulo: string; tempo: string } {
  const km = Number.isInteger(split.km) ? String(split.km) : virgula(split.km, 2);
  const tempo =
    valido(split.duration_s) && split.duration_s > 0
      ? minSeg(split.duration_s)
      : RITMO_INVALIDO;
  return { rotulo: `Km ${km}`, tempo };
}
