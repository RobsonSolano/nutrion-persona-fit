// Lógica pura da tela de resumo do cárdio GPS: barras dos parciais e montagem do payload de envio.
import { estimarCalorias, montarPayloadGps, type PayloadCardioGps } from './cardioActivity';
import type { CadenciaSalva } from './cardioCadencia';
import { PRECISAO_MAX_M, qualidadeGps, type PontoGps, type Trajeto } from './cardioGps';
import { formatSplit, formatVelocidade, valido, type CardioSplit } from './cardioFormat';
import { finalizarRota, tempoMovimentoMs, tempoTotalMs, type SessaoGps } from './cardioSessao';

export type BarraParcial = {
  rotulo: string;
  /** Tempo do km (`5'31"`) ou, na bike, a velocidade (`20,0 km/h`). */
  valor: string;
  /** 0 a 1; a parcial mais rápida é 1. */
  proporcao: number;
  melhor: boolean;
};

const PROPORCAO_MINIMA = 0.08;

/** Uma barra por parcial: quanto mais rápida, mais cheia; a mais rápida vem em destaque. */
export function barrasParciais(splits: CardioSplit[], usaKmh: boolean): BarraParcial[] {
  const duracoes = splits.map((s) => (valido(s.duration_s) && s.duration_s > 0 ? s.duration_s : null));
  const validas = duracoes.filter((d): d is number => d !== null);
  const menor = validas.length ? Math.min(...validas) : 0;
  const indiceMelhor = duracoes.indexOf(menor);
  return splits.map((s, i) => {
    const f = formatSplit(s);
    const d = duracoes[i];
    return {
      rotulo: f.rotulo,
      valor: usaKmh && d !== null ? formatVelocidade(1000 / d) : f.tempo,
      proporcao: d === null ? PROPORCAO_MINIMA : Math.max(PROPORCAO_MINIMA, menor / d),
      melhor: i === indiceMelhor,
    };
  });
}

/** Frase de qualidade do GPS no resumo (pontos aceitos, descartados e precisão média). */
export function textoQualidadeGps(t: Trajeto): string {
  const q = qualidadeGps(t);
  const media =
    q.avg_accuracy_m !== null ? ` · precisão média ${String(q.avg_accuracy_m).replace('.', ',')} m` : '';
  return `GPS: ${q.points - q.discarded} pontos aceitos · ${q.discarded} descartados (precisão pior que ${PRECISAO_MAX_M} m)${media}.`;
}

/** Payload da RPC a partir da sessão finalizada. Pontos brutos ficam de fora: só a rota simplificada vai. */
export function montarPayloadResumo(i: {
  sessao: SessaoGps;
  clientId: string;
  pontos: PontoGps[];
  pesoKg: number | null;
  notas: string;
  devicePlatform: 'ios' | 'android';
  appVersion: string | null;
  cadencia?: CadenciaSalva | null;
}): PayloadCardioGps {
  const { sessao } = i;
  if (sessao.finalizadoEm === null) throw new Error('cardio_sessao_nao_finalizada');
  const fim = sessao.finalizadoEm;
  const elapsedS = tempoTotalMs(sessao, fim) / 1000;
  const movingS = tempoMovimentoMs(sessao, fim) / 1000;
  const distanciaM = sessao.trajeto.distanciaM;
  return montarPayloadGps({
    clientId: i.clientId,
    tipo: sessao.tipo,
    inicio: new Date(sessao.iniciadoEm),
    elapsedS,
    movingS,
    distanciaM,
    maxVelocidadeMps: sessao.trajeto.maxVelocidadeMps,
    calorias: estimarCalorias({
      tipo: sessao.tipo,
      elapsedS: movingS,
      distanceM: distanciaM,
      pesoKg: i.pesoKg,
    }).kcal,
    rota: finalizarRota(i.pontos),
    splits: sessao.trajeto.splits,
    qualidade: qualidadeGps(sessao.trajeto),
    notas: i.notas,
    devicePlatform: i.devicePlatform,
    appVersion: i.appVersion,
    cadencia: i.cadencia,
  });
}
