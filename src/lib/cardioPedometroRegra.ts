// Regras puras do pedômetro (sem React Native nem sensores): quando assinar
// os passos e como traduzir a resposta de permissão.

import { modalidade, type CardioActivityType } from '@/lib/cardioActivity';
import type { FaseGps, OrigemSessao } from '@/stores/useCardioGpsStore';

export type PermissaoPedometro = 'concedida' | 'negada' | 'nao_perguntada';

type EntradaCadencia = {
  origem: OrigemSessao | null;
  tipo: CardioActivityType | null;
  disponivel: boolean;
  permissao: PermissaoPedometro;
};

/** Há cadência a mostrar: modalidade com cadência, sessão de execução, sensor e permissão. */
export function cadenciaDisponivel(i: EntradaCadencia): boolean {
  if (i.origem !== 'execucao' || !i.tipo) return false;
  return modalidade(i.tipo).temCadencia && i.disponivel && i.permissao === 'concedida';
}

export function deveAssinarPedometro(i: EntradaCadencia & { fase: FaseGps; appAtivo: boolean }): boolean {
  if (i.fase !== 'gravando' && i.fase !== 'pausado') return false;
  return cadenciaDisponivel(i) && i.appAtivo;
}

export function traduzirPermissaoPedometro(r: {
  granted: boolean;
  canAskAgain: boolean;
  status: string;
}): PermissaoPedometro {
  if (r.granted) return 'concedida';
  return r.status === 'undetermined' || r.canAskAgain ? 'nao_perguntada' : 'negada';
}
