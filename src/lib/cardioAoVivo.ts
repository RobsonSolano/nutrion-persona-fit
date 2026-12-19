// Textos e regras puras da tela ao vivo do cárdio GPS (aguardar sinal, gravar, pausar).
import { modalidade, tipoDoParametro, type CardioActivityType } from './cardioActivity';
import { PRECISAO_MAX_M, PRECISAO_PRONTO_M, gpsPronto } from './cardioGps';

/** Param de rota → tipo com GPS (corrida, caminhada, bike) ou null. */
export function tipoGpsDoParametro(p: string | string[] | undefined): CardioActivityType | null {
  const t = tipoDoParametro(p);
  return t && modalidade(t).gps ? t : null;
}

const metros = (acc: number) => `${Math.round(acc)} m`;

/** Selo de precisão enquanto aguarda o sinal. */
export function seloAguardando(acc: number | null): { texto: string; pronto: boolean } {
  if (acc === null) return { texto: 'GPS procurando', pronto: false };
  if (gpsPronto(acc)) return { texto: `GPS pronto · ${metros(acc)}`, pronto: true };
  return { texto: `GPS procurando · ${metros(acc)}`, pronto: false };
}

export function fraseAguardando(pronto: boolean): string {
  return pronto ? 'Sinal bom. Pode começar.' : 'Procurando satélites. Fique em local aberto.';
}

/** Selo de precisão durante a gravação; `descartado` = a última leitura passou de 25 m. */
export function seloGravando(acc: number | null, descartado?: boolean): string {
  if (acc === null) return 'GPS procurando';
  const base = `GPS ${metros(acc)}`;
  return descartado && acc > PRECISAO_MAX_M ? `${base} · ponto descartado` : base;
}

/** Dica sob o botão Iniciar quando o sinal ainda não está bom. */
export const dicaPrecisaoAguardando = `Iniciar libera com precisão de até ${PRECISAO_PRONTO_M} m.`;

export function subtituloGravacao(pausa: 'manual' | 'auto' | null): string {
  if (pausa === 'manual') return 'Pausada';
  if (pausa === 'auto') return 'Auto-pausa: parado';
  return 'Gravando trajeto';
}
