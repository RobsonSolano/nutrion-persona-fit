// Médias do Resumo calculadas com os mesmos inteiros que vão para o payload e para a RPC,
// para o Resumo e o detalhe do cárdio mostrarem exatamente o mesmo ritmo e velocidade.

import { ritmoMedioSegKm } from '@/lib/cardioGps';

/** Segundos em movimento como são salvos: truncados, no mínimo 1 e nunca acima do total. */
export function movimentoSalvoS(movimentoS: number, totalS: number): number {
  return Math.min(Math.max(1, Math.floor(totalS)), Math.max(1, Math.floor(movimentoS)));
}

/** Distância inteira em metros como é salva; null quando inválida ou menor que 1 m. */
export function distanciaSalvaM(distanciaM: number): number | null {
  const dist = Math.round(distanciaM);
  return Number.isFinite(dist) && dist >= 1 ? dist : null;
}

export function mediasDoResumo(i: { movimentoS: number; distanciaM: number; totalS: number }): {
  movingS: number;
  ritmoMedioSegKm: number | null;
  velocidadeMediaMps: number | null;
} {
  const movingS = movimentoSalvoS(i.movimentoS, i.totalS);
  const dist = distanciaSalvaM(i.distanciaM);
  if (dist === null) return { movingS, ritmoMedioSegKm: null, velocidadeMediaMps: null };
  const ritmo = ritmoMedioSegKm(movingS, dist);
  return {
    movingS,
    ritmoMedioSegKm: ritmo === null ? null : Math.round(ritmo),
    velocidadeMediaMps: Math.round((dist / movingS) * 1000) / 1000,
  };
}
