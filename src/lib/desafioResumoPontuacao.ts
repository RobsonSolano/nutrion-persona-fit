/**
 * Textos curtos de pontuação do desafio: "Pontua por" da prévia do convite, nota do
 * "Outro" no lançamento e posição grande do card. Regra pura (sem react-native/expo).
 */
import { pts } from './challengeScoring';
import type { EstadoDesafio, ResumoPontuacao } from '@/types/desafios';


const TITULO: Record<ResumoPontuacao['scoring_preset'], string> = {
  presenca: 'Presença',
  minutos: 'Minutos',
  calorias: 'Calorias',
  distancia: 'Distância',
  personalizado: 'Personalizado',
};

/** "Pontua por": título do modo e detalhe das formas ligadas (com o teto diário, se houver). */
export function pontuaPor(r: ResumoPontuacao): { titulo: string; detalhe: string } {
  const partes: string[] = [];
  if (r.points_per_entry > 0) partes.push(`${pts(r.points_per_entry)} por lançamento`);
  if (r.points_per_time > 0 && r.time_step_min) partes.push(`${pts(r.points_per_time)} a cada ${r.time_step_min} min`);
  if (r.points_per_km > 0) partes.push(`${pts(r.points_per_km)} por km`);
  if (r.points_per_100kcal > 0) partes.push(`${pts(r.points_per_100kcal)} a cada 100 kcal`);
  const comValor = r.activity_rules.filter((a) => a.points > 0).length;
  if (comValor > 0) partes.push(`valor por atividade (${comValor})`);
  if (r.daily_points_cap != null) partes.push(`máx. ${pts(r.daily_points_cap)} por dia`);
  return { titulo: TITULO[r.scoring_preset] ?? r.scoring_preset, detalhe: partes.join(' · ') };
}

const SUFIXO_OUTRO = 'Distância e calorias não contam pontos.';
export const NOTA_OUTRO_PADRAO = `Outro conta lançamento e tempo. ${SUFIXO_OUTRO}`;

/** Nota sob os campos do lançamento quando a atividade escolhida é "Outro". */
export function notaOutro(r?: ResumoPontuacao): string {
  if (!r || r.scoring_preset !== 'personalizado') return NOTA_OUTRO_PADRAO;
  const itens: string[] = [];
  if (r.points_per_entry > 0) itens.push('lançamento');
  if (r.points_per_time > 0 && r.time_step_min) itens.push('tempo');
  const regraOutro = r.activity_rules.find((a) => a.activity_key === 'outro');
  if (regraOutro && regraOutro.points > 0) itens.push('o valor da atividade Outro');
  if (itens.length === 0) return 'Outro não conta pontos neste desafio.';
  const lista = itens.length === 1 ? itens[0] : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
  return `Outro conta ${lista}. ${SUFIXO_OUTRO}`;
}

/** Posição grande do card: só com desafio ativo em andamento/encerrado e posição conhecida. */
export function posicaoCard(r: {
  estado: EstadoDesafio;
  my_status: 'active' | 'pending';
  my_rank: number | null;
}): { numero: string; legenda: string } | null {
  if (r.my_status !== 'active' || r.my_rank == null || r.estado === 'futuro') return null;
  return { numero: `${r.my_rank}º`, legenda: r.estado === 'encerrado' ? 'final' : 'hoje' };
}
