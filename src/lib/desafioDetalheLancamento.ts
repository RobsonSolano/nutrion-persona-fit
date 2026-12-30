// Textos do detalhe do lançamento (DS-71). Regra pura, sempre no fuso do desafio.
import { dois } from './cardioFormat';
import { relogioNoFuso } from './challengePeriods';
import { formatarDuracao } from './desafioCheckin';
import { linhaAtividade } from './desafioFeed';
import type { AtividadeDoLancamento, DetalheLancamento } from '@/types/desafios';

function relogio(iso: string, fuso: string): Date | null {
  const instante = new Date(iso);
  return Number.isNaN(instante.getTime()) ? null : relogioNoFuso(instante, fuso);
}

const hhmm = (r: Date) => `${dois(r.getUTCHours())}:${dois(r.getUTCMinutes())}`;

/** "21:58"; ISO inválido → "". */
export function horaNoFuso(iso: string, fuso: string): string {
  const r = relogio(iso, fuso);
  return r ? hhmm(r) : '';
}

/** "22/12 às 21:58"; ISO inválido → "". */
export function dataHoraNoFuso(iso: string, fuso: string): string {
  const r = relogio(iso, fuso);
  return r ? `${dois(r.getUTCDate())}/${dois(r.getUTCMonth() + 1)} às ${hhmm(r)}` : '';
}

const PRAZO_EDITAR_MS = 24 * 60 * 60 * 1000;

/** Quanto falta do prazo de Editar/Remover (24 h do cadastro); negativo = venceu. */
export function msAteFimDoPrazo(createdAt: string, agora: number): number {
  return Date.parse(createdAt) + PRAZO_EDITAR_MS - agora;
}

/** "22:00 · 1 h 30": início e tempo total; ISO inválido → só o total. */
export function inicioETotalDetalhe(
  d: Pick<DetalheLancamento, 'started_at' | 'total_minutes' | 'timezone'>,
): string {
  return [horaNoFuso(d.started_at, d.timezone), formatarDuracao(d.total_minutes)]
    .filter(Boolean)
    .join(' · ');
}

/** Linhas da seção "Sobre a foto", na ordem de exibição. */
export function linhasSobreAFoto(
  d: Pick<
    DetalheLancamento,
    'timezone' | 'photo_taken_at' | 'photo_original_name' | 'created_at' | 'updated_at'
  >,
): string[] {
  const tirada = d.photo_taken_at ? dataHoraNoFuso(d.photo_taken_at, d.timezone) : '';
  const linhas = [tirada ? `Tirada em ${tirada}` : 'Foto sem data'];
  if (d.photo_original_name) linhas.push(`Arquivo: ${d.photo_original_name}`);
  linhas.push(`Lançado no app em ${dataHoraNoFuso(d.created_at, d.timezone)}`);
  if (d.updated_at) linhas.push(`Editado em ${dataHoraNoFuso(d.updated_at, d.timezone)}`);
  return linhas;
}

/** "Por lançamento 10 · Musculação 15 · Esteira 10 · Tempo 9 = 44". */
export function textoComposicaoPontos(
  d: Pick<DetalheLancamento, 'activities' | 'pontos'>,
): string {
  const { pontos } = d;
  const parcelas: [string, number][] = [
    ['Por lançamento', pontos.lancamento],
    ...d.activities.map((a): [string, number] => [a.label, a.points]),
    ['Tempo', pontos.tempo],
    ['Distância', pontos.km],
    ['Calorias', pontos.kcal],
  ];
  const texto = parcelas
    .filter(([, valor]) => valor > 0)
    .map(([rotulo, valor]) => `${rotulo} ${valor}`)
    .join(' · ');
  return texto ? `${texto} = ${pontos.total}` : '0 pts';
}

/** "22:00 · Musculação · 1 h" (mais km e kcal quando houver). */
export function linhaAtividadeDetalhe(a: AtividadeDoLancamento, fuso: string): string {
  const hora = horaNoFuso(a.started_at, fuso);
  return hora ? `${hora} · ${linhaAtividade(a)}` : linhaAtividade(a);
}
