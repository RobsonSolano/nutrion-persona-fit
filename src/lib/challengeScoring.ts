// Pontuação dos desafios (spec 2026-12-20-desafios, T02). Lógica pura, sem RN.
//
// Fórmula única; o servidor (T04) replica exatamente esta conta e os mesmos
// casos de teste. O app só a usa para a prévia (criação e modal de lançar):
//   points_raw = por lançamento + pontos da atividade
//              + floor(min / N) × pts por tempo
//              + floor(distance_m × pts por km / 1000)   (inteiro, sem float)
//              + floor(kcal / 100) × pts por 100 kcal
// Parcela desligada = 0. `tempo` ignora km; `outro` e `habito` só pontuam por
// lançamento, por atividade e por tempo (sem km e kcal).
// O teto diário NÃO entra aqui: é aplicado no ranking (challengeRanking).

export type ModoPontuacao = 'presenca' | 'minutos' | 'calorias' | 'distancia' | 'personalizado';
export type ModoPronto = Exclude<ModoPontuacao, 'personalizado'>;
export type TipoAtividade = 'dist' | 'tempo' | 'habito' | 'outro';

export type RegraPontuacao = {
  points_per_entry: number;
  points_per_time: number;
  /** Minutos por bloco de tempo; null quando a forma está desligada. */
  time_step_min: number | null;
  points_per_km: number;
  points_per_100kcal: number;
  /** Teto de pontos por dia; null = sem teto. */
  daily_points_cap: number | null;
  /** activity_key -> pontos da atividade. Sem linha = 0. */
  activity_rules: Record<string, number>;
};

export type Lancamento = {
  activity_key: string;
  kind: TipoAtividade;
  duration_min: number;
  distance_m: number | null;
  calories: number | null;
  /** Só para a prévia: nome da modalidade ("corrida") usado no texto. */
  rotuloAtividade?: string;
};

export const MODOS_PRONTOS: Record<ModoPronto, RegraPontuacao> = {
  presenca: { points_per_entry: 10, points_per_time: 0, time_step_min: null, points_per_km: 0, points_per_100kcal: 0, daily_points_cap: 20, activity_rules: {} },
  minutos: { points_per_entry: 0, points_per_time: 10, time_step_min: 10, points_per_km: 0, points_per_100kcal: 0, daily_points_cap: 120, activity_rules: {} },
  calorias: { points_per_entry: 0, points_per_time: 0, time_step_min: null, points_per_km: 0, points_per_100kcal: 10, daily_points_cap: 100, activity_rules: {} },
  distancia: { points_per_entry: 0, points_per_time: 0, time_step_min: null, points_per_km: 10, points_per_100kcal: 0, daily_points_cap: null, activity_rules: {} },
};

export const PASSOS_TEMPO = [5, 10, 15, 30, 60] as const;

// Limites iguais aos do servidor (contrato banco <-> app).
export const LIMITE_PONTOS_FORMA = 1000;
export const LIMITE_TETO_DIA = 10000;

export const MSG_SEM_FORMA = 'Ligue pelo menos uma forma de pontuar.';
export const MSG_SEM_VALOR = 'Informe os pontos de cada forma ligada.';
export const MSG_PASSO_INVALIDO = 'Escolha a cada quantos minutos vale o ponto: 5, 10, 15, 30 ou 60.';
export const MSG_SEM_MAXIMO = 'Informe o máximo de pontos por dia.';
export const MSG_FORA_DO_LIMITE = `Use números inteiros: até ${LIMITE_PONTOS_FORMA} pontos por forma e até ${LIMITE_TETO_DIA} por dia.`;

export function regraDoModo(modo: ModoPronto): RegraPontuacao {
  const r = MODOS_PRONTOS[modo];
  return { ...r, activity_rules: { ...r.activity_rules } };
}

/** Inteiro >= 0; qualquer outra coisa (null, NaN, negativo) vira 0. */
function inteiroNaoNegativo(v: number | null | undefined): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

type Parcelas = { lancamento: number; atividade: number; tempo: number; km: number; kcal: number };

function parcelas(regra: RegraPontuacao, l: Lancamento): Parcelas {
  const min = inteiroNaoNegativo(l.duration_min);
  const passo = regra.time_step_min;
  const usaKm = l.kind === 'dist';
  const usaKcal = l.kind === 'dist' || l.kind === 'tempo';
  return {
    lancamento: regra.points_per_entry,
    atividade: regra.activity_rules[l.activity_key] ?? 0,
    tempo: passo && passo > 0 ? Math.floor(min / passo) * regra.points_per_time : 0,
    km: usaKm ? Math.floor((inteiroNaoNegativo(l.distance_m) * regra.points_per_km) / 1000) : 0,
    kcal: usaKcal ? Math.floor(inteiroNaoNegativo(l.calories) / 100) * regra.points_per_100kcal : 0,
  };
}

export function calcularPontos(regra: RegraPontuacao, l: Lancamento): number {
  const p = parcelas(regra, l);
  return p.lancamento + p.atividade + p.tempo + p.km + p.kcal;
}

export type FormaPontuacao = 'lancamento' | 'atividade' | 'tempo' | 'km' | 'kcal';

/** Formas com valor na regra (para resumir "como pontua"). */
export function formasLigadas(regra: RegraPontuacao): FormaPontuacao[] {
  const out: FormaPontuacao[] = [];
  if (regra.points_per_entry > 0) out.push('lancamento');
  if (Object.values(regra.activity_rules).some((v) => v > 0)) out.push('atividade');
  if (regra.points_per_time > 0 && regra.time_step_min) out.push('tempo');
  if (regra.points_per_km > 0) out.push('km');
  if (regra.points_per_100kcal > 0) out.push('kcal');
  return out;
}

export type ParcelaExplicada = { forma: FormaPontuacao; rotulo: string; pontos: number };

export const pts = (n: number) => `${n} ${n === 1 ? 'pt' : 'pts'}`;

/** Parcelas > 0 e o total, para a prévia ("10 por lançamento + 15 da corrida = 25 pts"). */
export function explicarPontos(
  regra: RegraPontuacao,
  l: Lancamento,
): { parcelas: ParcelaExplicada[]; total: number; texto: string } {
  const p = parcelas(regra, l);
  const nome = l.rotuloAtividade ?? l.activity_key;
  const lista: ParcelaExplicada[] = [
    { forma: 'lancamento', rotulo: 'por lançamento', pontos: p.lancamento },
    { forma: 'atividade', rotulo: l.kind === 'outro' ? 'por atividade (Outro)' : `da ${nome}`, pontos: p.atividade },
    { forma: 'tempo', rotulo: 'por tempo', pontos: p.tempo },
    { forma: 'km', rotulo: 'por distância', pontos: p.km },
    { forma: 'kcal', rotulo: 'por calorias', pontos: p.kcal },
  ];
  const ativas = lista.filter((x) => x.pontos > 0);
  const total = ativas.reduce((s, x) => s + x.pontos, 0);
  const texto = ativas.length === 0 ? '0 pts' : `${ativas.map((x) => `${x.pontos} ${x.rotulo}`).join(' + ')} = ${pts(total)}`;
  return { parcelas: ativas, total, texto };
}

export type FormPersonalizado = {
  porLancamento: { ligado: boolean; pontos: number | null };
  porAtividade: { ligado: boolean; regras: Record<string, number | null> };
  porTempo: { ligado: boolean; pontos: number | null; passoMin: number | null };
  maximoPorDia: number | null;
};

export type ErroPersonalizado = 'sem_forma' | 'sem_valor' | 'passo_invalido' | 'sem_maximo' | 'fora_do_limite';

export type ResultadoPersonalizado =
  | { ok: true; regra: RegraPontuacao }
  | { ok: false; erro: ErroPersonalizado; mensagem: string };

const falha = (erro: ErroPersonalizado, mensagem: string): ResultadoPersonalizado => ({ ok: false, erro, mensagem });
const ehInteiro = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isInteger(v);

/** Pontos de uma forma ligada: vazio/0 = sem_valor; inteiro fora de 1..limite = fora_do_limite. */
function validarPontosForma(v: number | null, limite: number, semValor: 'sem_valor' | 'sem_maximo'): ResultadoPersonalizado | null {
  if (v == null || v === 0) return falha(semValor, semValor === 'sem_maximo' ? MSG_SEM_MAXIMO : MSG_SEM_VALOR);
  if (!ehInteiro(v) || v < 1 || v > limite) return falha('fora_do_limite', MSG_FORA_DO_LIMITE);
  return null;
}

/**
 * Valida o formulário do Personalizado com os mesmos limites do servidor e
 * devolve a regra. Forma desligada vira 0/null (como o banco grava).
 */
export function validarPersonalizado(form: FormPersonalizado): ResultadoPersonalizado {
  const { porLancamento, porAtividade, porTempo, maximoPorDia } = form;
  if (!porLancamento.ligado && !porAtividade.ligado && !porTempo.ligado) return falha('sem_forma', MSG_SEM_FORMA);

  let pontosEntrada = 0;
  if (porLancamento.ligado) {
    const erro = validarPontosForma(porLancamento.pontos, LIMITE_PONTOS_FORMA, 'sem_valor');
    if (erro) return erro;
    pontosEntrada = porLancamento.pontos as number;
  }

  const regras: Record<string, number> = {};
  if (porAtividade.ligado) {
    for (const [chave, v] of Object.entries(porAtividade.regras)) {
      if (v == null || v === 0) continue; // sem valor = 0 nessa parcela
      if (!ehInteiro(v) || v < 0 || v > LIMITE_PONTOS_FORMA) return falha('fora_do_limite', MSG_FORA_DO_LIMITE);
      regras[chave] = v;
    }
    if (Object.keys(regras).length === 0) return falha('sem_valor', MSG_SEM_VALOR);
  }

  let pontosTempo = 0;
  let passo: number | null = null;
  if (porTempo.ligado) {
    const erro = validarPontosForma(porTempo.pontos, LIMITE_PONTOS_FORMA, 'sem_valor');
    if (erro) return erro;
    if (!(PASSOS_TEMPO as readonly number[]).includes(porTempo.passoMin as number)) {
      return falha('passo_invalido', MSG_PASSO_INVALIDO);
    }
    pontosTempo = porTempo.pontos as number;
    passo = porTempo.passoMin;
  }

  const erroTeto = validarPontosForma(maximoPorDia, LIMITE_TETO_DIA, 'sem_maximo');
  if (erroTeto) return erroTeto;

  return {
    ok: true,
    regra: {
      points_per_entry: pontosEntrada,
      points_per_time: pontosTempo,
      time_step_min: passo,
      points_per_km: 0,
      points_per_100kcal: 0,
      daily_points_cap: maximoPorDia as number,
      activity_rules: regras,
    },
  };
}
