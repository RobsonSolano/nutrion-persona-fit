/**
 * Texto da aba "Regras" do desafio, a partir do `challenge_detail`.
 * Regra pura (sem react-native/expo), testada em desafioRegrasTexto.test.ts.
 */
import { ROTULO_PERIODO, rotuloPeriodoDesafio, type PeriodoRanking } from './challengePeriods';
import { formasLigadas, type RegraPontuacao } from './challengeScoring';

export type RegrasEntrada = {
  scoring_preset: 'presenca' | 'minutos' | 'calorias' | 'distancia' | 'personalizado';
  points_per_entry: number;
  points_per_time: number;
  time_step_min: number | null;
  points_per_km: number;
  points_per_100kcal: number;
  daily_points_cap: number | null;
  max_entries_per_day: number;
  backlog_days: number;
  allow_other: boolean;
  main_period: PeriodoRanking;
  starts_on: string;
  ends_on: string;
  activity_rules: { activity_key: string; label: string; points: number }[];
};

export type LinhaRegra = { chave: string; texto: string };
export type RegrasTexto = {
  linhas: LinhaRegra[];
  /** Tabela por atividade (só no Personalizado, só as que pontuam). */
  atividades: { rotulo: string; texto: string }[];
};

const pts = (n: number) => `${n} ${n === 1 ? 'pt' : 'pts'}`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function linhasRegras(e: RegrasEntrada): RegrasTexto {
  const regra: RegraPontuacao = {
    points_per_entry: e.points_per_entry,
    points_per_time: e.points_per_time,
    time_step_min: e.time_step_min,
    points_per_km: e.points_per_km,
    points_per_100kcal: e.points_per_100kcal,
    daily_points_cap: e.daily_points_cap,
    activity_rules: Object.fromEntries(e.activity_rules.map((r) => [r.activity_key, r.points])),
  };

  const porForma: Record<string, string> = {
    lancamento: `${pts(e.points_per_entry)} por lançamento`,
    tempo: `${pts(e.points_per_time)} a cada ${e.time_step_min} min`,
    km: `${pts(e.points_per_km)} por km`,
    kcal: `${pts(e.points_per_100kcal)} a cada 100 kcal`,
  };

  const linhas: LinhaRegra[] = [];
  let atividades: RegrasTexto['atividades'] = [];

  if (e.scoring_preset === 'personalizado') {
    linhas.push({ chave: 'modo', texto: 'Personalizado' });
    for (const forma of formasLigadas(regra)) {
      if (forma === 'atividade') continue;
      linhas.push({ chave: `forma-${forma}`, texto: porForma[forma] });
    }
    atividades = e.activity_rules
      .filter((r) => r.points > 0)
      .map((r) => ({ rotulo: r.label, texto: pts(r.points) }));
  } else {
    const modo: Record<string, string> = {
      presenca: `Presença: ${porForma.lancamento}`,
      minutos: `Minutos: ${porForma.tempo}`,
      calorias: `Calorias: ${porForma.kcal}`,
      distancia: `Distância: ${porForma.km}`,
    };
    linhas.push({ chave: 'modo', texto: modo[e.scoring_preset] ?? e.scoring_preset });
  }

  linhas.push({
    chave: 'teto',
    texto: e.daily_points_cap === null ? 'Sem teto diário' : `Máximo de ${pts(e.daily_points_cap)} por dia`,
  });
  linhas.push({
    chave: 'janela',
    texto:
      e.backlog_days <= 0
        ? 'Só no mesmo dia'
        : `Dá para lançar até ${plural(e.backlog_days, 'dia', 'dias')} atrás`,
  });
  linhas.push({
    chave: 'maximo',
    texto: `Até ${plural(e.max_entries_per_day, 'lançamento', 'lançamentos')} por dia`,
  });
  linhas.push({ chave: 'outro', texto: e.allow_other ? "Aceita 'Outro'" : "Não aceita 'Outro'" });
  linhas.push({ chave: 'principal', texto: `Ranking principal: ${ROTULO_PERIODO[e.main_period]}` });
  linhas.push({ chave: 'periodo', texto: `Período: ${rotuloPeriodoDesafio(e.starts_on, e.ends_on)}` });

  return { linhas, atividades };
}
