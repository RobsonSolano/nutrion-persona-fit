// Regras puras da cadência (passos/min) do cárdio. Sem React Native nem sensores:
// o serviço do pedômetro alimenta estas funções. Estado serializável; o
// relógio entra por parâmetro (`agora`, em ms).

export const MAX_PASSOS = 200_000;
export const MAX_CADENCIA_SPM = 300;
const COBERTURA_MINIMA = 0.8;
const JANELA_AO_VIVO_MS = 20_000;
const AQUECIMENTO_MS = 10_000;
const HISTORICO_MS = 60_000;

export type CadenciaEstado = {
  /** Total de passos contados na atividade. */
  passos: number;
  /** Último "passos desde a assinatura" informado pelo pedômetro. */
  ultimoValor: number | null;
  /** Total acumulado por instante, só os últimos ~60 s. */
  amostras: { ts: number; passos: number }[];
  /** Tempo acumulado com assinatura aberta (cobertura do pedômetro). */
  coberturaMs: number;
  assinadaDesde: number | null;
};

export function cadenciaVazia(): CadenciaEstado {
  return { passos: 0, ultimoValor: null, amostras: [], coberturaMs: 0, assinadaDesde: null };
}

/** Abre uma assinatura do pedômetro (que recomeça do zero). Idempotente. */
export function abrirAssinatura(c: CadenciaEstado, agora: number): CadenciaEstado {
  if (c.assinadaDesde != null) return c;
  return { ...c, ultimoValor: null, assinadaDesde: agora };
}

/** Registra "passos desde a assinatura"; só soma ao total quando `contar`. */
export function registrarPassos(
  c: CadenciaEstado,
  passosDesdeAssinatura: number,
  agora: number,
  contar: boolean,
): CadenciaEstado {
  const delta = Math.max(0, passosDesdeAssinatura - (c.ultimoValor ?? 0));
  const passos = contar ? c.passos + delta : c.passos;
  const amostras = [...c.amostras, { ts: agora, passos }].filter((a) => agora - a.ts <= HISTORICO_MS);
  return { ...c, passos, ultimoValor: passosDesdeAssinatura, amostras };
}

/** Fecha a assinatura somando o tempo coberto. */
export function fecharAssinatura(c: CadenciaEstado, agora: number): CadenciaEstado {
  if (c.assinadaDesde == null) return c;
  return {
    ...c,
    coberturaMs: c.coberturaMs + Math.max(0, agora - c.assinadaDesde),
    assinadaDesde: null,
  };
}

/** Passos/min na janela recente; null sem assinatura ou em aquecimento. */
export function cadenciaAoVivoSpm(
  c: CadenciaEstado,
  agora: number,
  janelaMs: number = JANELA_AO_VIVO_MS,
): number | null {
  if (c.assinadaDesde == null) return null;
  const desde = agora - c.assinadaDesde;
  if (desde < AQUECIMENTO_MS) return null;
  const janela = Math.min(janelaMs, desde);
  const inicio = agora - janela;
  const noFim = c.amostras.length > 0 ? c.amostras[c.amostras.length - 1].passos : c.passos;
  // Referência: última amostra até o início da janela (ou o total na abertura).
  let base: number | null = null;
  for (const a of c.amostras) {
    if (a.ts <= inicio) base = a.passos;
  }
  if (base == null) {
    const primeira = c.amostras.find((a) => a.ts >= inicio);
    base = primeira ? primeira.passos : noFim;
  }
  const passos = Math.max(0, noFim - base);
  return Math.round((passos / janela) * 60_000);
}

/** Média em passos/min pelo tempo em movimento; null se inconsistente. */
export function cadenciaMediaSpm(passos: number, movingS: number): number | null {
  if (!Number.isFinite(passos) || !Number.isFinite(movingS)) return null;
  if (movingS < 60 || passos <= 0) return null;
  const spm = Math.round((passos / movingS) * 60);
  return spm >= 1 && spm <= MAX_CADENCIA_SPM ? spm : null;
}

/** O que gravar: iOS (janela inteira) tem prioridade; Android exige cobertura. */
export type CadenciaSalva = { passos: number; mediaSpm: number };

export function cadenciaParaSalvar(i: {
  passosIos: number | null;
  estado: CadenciaEstado | null;
  totalMs: number;
  movingS: number;
}): CadenciaSalva | null {
  let passos: number | null = null;
  if (i.passosIos != null && i.passosIos > 0) {
    passos = i.passosIos;
  } else if (i.estado && i.totalMs > 0 && i.estado.coberturaMs / i.totalMs >= COBERTURA_MINIMA) {
    passos = i.estado.passos;
  }
  if (passos == null) return null;
  const mediaSpm = cadenciaMediaSpm(passos, i.movingS);
  return mediaSpm == null ? null : { passos, mediaSpm };
}

export function formatCadencia(spm: number): string {
  return `${Math.round(spm)} passos/min`;
}

export function formatPassos(n: number): string {
  const s = String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${s} passos`;
}
