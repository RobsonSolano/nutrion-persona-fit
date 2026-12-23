// Pontuação dos desafios (spec 2026-12-20-desafios, T02). Lógica pura, sem RN.
//
// Fórmula única; o servidor (T04/T24) replica exatamente esta conta e os mesmos
// casos de teste. O app só a usa para a prévia (criação e tela de lançar):
//   points_raw = por lançamento (1 vez) + pontos de cada atividade
//              + floor(min total / N) × pts por tempo
//              + floor(Σ distance_m × pts por km / 1000)   (inteiro, sem float)
//              + floor(Σ kcal / 100) × pts por 100 kcal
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

export type AtividadePontuavel = {
  activity_key: string;
  kind: TipoAtividade;
  distance_m: number | null;
  calories: number | null;
  /** Só para a prévia: nome da modalidade ("corrida") usado no texto. */
  rotulo?: string;
};

/** Um lançamento com 1 ou mais atividades; o tempo que vale é o total. */
export type CheckinPontuavel = { total_minutes: number; atividades: AtividadePontuavel[] };

type Parcelas = { lancamento: number; atividade: number; tempo: number; km: number; kcal: number };

function parcelas(regra: RegraPontuacao, c: CheckinPontuavel): Parcelas {
  const min = inteiroNaoNegativo(c.total_minutes);
  const passo = regra.time_step_min;
  let atividade = 0;
  let metros = 0;
  let kcal = 0;
  for (const a of c.atividades) {
    atividade += regra.activity_rules[a.activity_key] ?? 0;
    if (a.kind === 'dist') metros += inteiroNaoNegativo(a.distance_m);
    if (a.kind === 'dist' || a.kind === 'tempo') kcal += inteiroNaoNegativo(a.calories);
  }
  return {
    lancamento: regra.points_per_entry,
    atividade,
    tempo: passo && passo > 0 ? Math.floor(min / passo) * regra.points_per_time : 0,
    km: Math.floor((metros * regra.points_per_km) / 1000),
    kcal: Math.floor(kcal / 100) * regra.points_per_100kcal,
  };
}

/** Lançamento de uma atividade só, no formato de várias. */
export function comoCheckin(l: Lancamento): CheckinPontuavel {
  return { total_minutes: l.duration_min, atividades: [{ ...l, rotulo: l.rotuloAtividade }] };
}

export function calcularPontosCheckin(regra: RegraPontuacao, c: CheckinPontuavel): number {
  const p = parcelas(regra, c);
  return p.lancamento + p.atividade + p.tempo + p.km + p.kcal;
}

export function calcularPontos(regra: RegraPontuacao, l: Lancamento): number {
  return calcularPontosCheckin(regra, comoCheckin(l));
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

export type PontosExplicados = { parcelas: ParcelaExplicada[]; total: number; texto: string };

function rotuloDaAtividade(atividades: AtividadePontuavel[]): string {
  if (atividades.length !== 1) return 'das atividades';
  const [a] = atividades;
  return a.kind === 'outro' ? 'por atividade (Outro)' : `da ${a.rotulo ?? a.activity_key}`;
}

/** Parcelas > 0 e o total, para a prévia ("10 por lançamento + 25 das atividades = 35 pts"). */
export function explicarPontosCheckin(regra: RegraPontuacao, c: CheckinPontuavel): PontosExplicados {
  const p = parcelas(regra, c);
  const lista: ParcelaExplicada[] = [
    { forma: 'lancamento', rotulo: 'por lançamento', pontos: p.lancamento },
    { forma: 'atividade', rotulo: rotuloDaAtividade(c.atividades), pontos: p.atividade },
    { forma: 'tempo', rotulo: 'por tempo', pontos: p.tempo },
    { forma: 'km', rotulo: 'por distância', pontos: p.km },
    { forma: 'kcal', rotulo: 'por calorias', pontos: p.kcal },
  ];
  const ativas = lista.filter((x) => x.pontos > 0);
  const total = ativas.reduce((s, x) => s + x.pontos, 0);
  const texto = ativas.length === 0 ? '0 pts' : `${ativas.map((x) => `${x.pontos} ${x.rotulo}`).join(' + ')} = ${pts(total)}`;
  return { parcelas: ativas, total, texto };
}

/** Versão de uma atividade só ("10 por lançamento + 15 da corrida = 25 pts"). */
export function explicarPontos(regra: RegraPontuacao, l: Lancamento): PontosExplicados {
  return explicarPontosCheckin(regra, comoCheckin(l));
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
