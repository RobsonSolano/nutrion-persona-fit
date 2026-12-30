// Lógica pura do card de compartilhar o cárdio (Story/Feed). Sem react-native nem expo-*:
// o componente passa PixelRatio, limites do mapa e tamanhos reais para estas funções.
// Medidas escaladas a partir da POC (card com ~360 px de largura).
import type { CardioActivityType } from '@/lib/cardioActivity';
import { rotuloModalidade } from '@/lib/cardioActivity';
import { formatDistanciaKmValor, dois, valido } from '@/lib/cardioFormat';
import { haversineM } from '@/lib/cardioGps';
import { segmentosDaRota, type Ponto } from '@/lib/polyline';

export type FormatoCard = 'story' | 'feed';
export type FundoCard = 'foto' | 'mapa';

export const ARTE = {
  story: { largura: 1080, altura: 1920 },
  feed: { largura: 1080, altura: 1350 },
} as const;

export const LARGURA_REFERENCIA = 360;
export const CORTE_PONTAS_M = 200;
export const MINIMO_PARA_CORTAR_M = 800;

export type CardioParaCompartilhar = {
  tipo: CardioActivityType;
  distanciaM: number | null;
  duracaoS: number;
  kcal: number | null;
  polyline: string | null;
  /** Onde começa cada trecho da polyline a partir do 2º (ver segmentosDaRota); sem quebra → null. */
  quebras: number[] | null;
};

/** Monta os dados do card a partir do resumo da sessão ou de um cárdio salvo. */
export function dadosParaCompartilhar(e: {
  tipo: CardioActivityType;
  distanceM: number | null | undefined;
  elapsedS: number | null | undefined;
  movingS: number | null | undefined;
  kcal: number | null | undefined;
  polyline: string | null | undefined;
  quebras?: number[] | null;
}): CardioParaCompartilhar {
  const duracaoS = valido(e.movingS) && e.movingS > 0 ? e.movingS : valido(e.elapsedS) && e.elapsedS > 0 ? e.elapsedS : 0;
  return {
    tipo: e.tipo,
    distanciaM: valido(e.distanceM) && e.distanceM >= 1 ? e.distanceM : null,
    duracaoS,
    kcal: valido(e.kcal) && Math.round(e.kcal) > 0 ? Math.round(e.kcal) : null,
    polyline: e.polyline || null,
    quebras: Array.isArray(e.quebras) && e.quebras.length > 0 ? [...e.quebras] : null,
  };
}

/**
 * Remove `cortarM` metros de cada ponta da rota (privacidade de casa), interpolando o
 * ponto exato do corte. Rota curta (≤ minimoM) ou com menos de 2 pontos fica intacta.
 */
export function esconderPontas(
  pontos: Ponto[],
  cortarM = CORTE_PONTAS_M,
  minimoM = MINIMO_PARA_CORTAR_M,
): { pontos: Ponto[]; cortado: boolean } {
  const copia = pontos.map((p) => ({ ...p }));
  if (pontos.length < 2) return { pontos: copia, cortado: false };
  const r = esconderPontasTrechos([pontos], cortarM, minimoM);
  return r.cortado ? { pontos: r.trechos[0] ?? [], cortado: true } : { pontos: copia, cortado: false };
}

/**
 * esconderPontas para a rota em trechos (buraco de GPS, pausa): a distância conta só o percurso
 * dentro dos trechos (o salto entre um e outro não é caminho), corta `cortarM` do começo do
 * primeiro e do fim do último, e trecho que cai inteiro numa ponta escondida sai. Trechos com
 * menos de 2 pontos saem. Não altera a entrada.
 */
export function esconderPontasTrechos(
  trechos: Ponto[][],
  cortarM = CORTE_PONTAS_M,
  minimoM = MINIMO_PARA_CORTAR_M,
): { trechos: Ponto[][]; cortado: boolean } {
  const validos = trechos.filter((t) => t.length >= 2).map((t) => t.map((p) => ({ ...p })));
  // Distância acumulada desde o começo da rota, ponto a ponto, sem contar os saltos entre trechos.
  let base = 0;
  const acums = validos.map((t) => {
    const acum = [base];
    for (let i = 1; i < t.length; i++) acum.push(acum[i - 1] + haversineM(t[i - 1], t[i]));
    base = acum[acum.length - 1];
    return acum;
  });
  const total = base;
  if (total <= minimoM || total - 2 * cortarM <= 0) return { trechos: validos, cortado: false };

  const inicio = cortarM;
  const fim = total - cortarM;
  const pontoEm = (t: Ponto[], acum: number[], d: number): Ponto => {
    let i = 1;
    while (i < acum.length - 1 && acum[i] < d) i++;
    const seg = acum[i] - acum[i - 1];
    const f = seg > 0 ? (d - acum[i - 1]) / seg : 0;
    const a = t[i - 1];
    const b = t[i];
    return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
  };

  const resultado: Ponto[][] = [];
  validos.forEach((t, k) => {
    const acum = acums[k];
    const de = Math.max(inicio, acum[0]);
    const ate = Math.min(fim, acum[acum.length - 1]);
    if (ate <= de) return;
    const meio = t.filter((_, i) => acum[i] > de && acum[i] < ate);
    resultado.push([pontoEm(t, acum, de), ...meio, pontoEm(t, acum, ate)]);
  });
  return { trechos: resultado, cortado: true };
}

/**
 * Decodifica a polyline (cortando nas quebras) com tolerância a texto inválido e, se pedido,
 * esconde as pontas. `trechos` é o que se desenha; `pontos` (todos juntos) serve para enquadrar.
 */
export function pontosDoCard(
  polyline: string | null | undefined,
  esconderInicioFim: boolean,
  quebras?: number[] | null,
): { pontos: Ponto[]; trechos: Ponto[][]; cortado: boolean } {
  let trechos: Ponto[][] = [];
  try {
    trechos = segmentosDaRota(polyline, quebras);
  } catch {
    trechos = [];
  }
  const r = esconderInicioFim ? esconderPontasTrechos(trechos) : { trechos, cortado: false };
  return { pontos: r.trechos.flat(), trechos: r.trechos, cortado: r.cortado };
}

/** 1712 → "00:28:32" (sempre HH:MM:SS). */
export function formatDuracaoCard(s: number): string {
  const t = valido(s) && s > 0 ? Math.floor(s) : 0;
  return `${dois(Math.floor(t / 3600))}:${dois(Math.floor((t % 3600) / 60))}:${dois(t % 60)}`;
}

export function tituloCard(tipo: string): string {
  return rotuloModalidade(tipo).toUpperCase();
}

export function numerosCard(d: CardioParaCompartilhar): { valor: string; rotulo: string }[] {
  const n: { valor: string; rotulo: string }[] = [];
  if (d.distanciaM !== null) n.push({ valor: `${formatDistanciaKmValor(d.distanciaM)} KM`, rotulo: 'DISTÂNCIA' });
  n.push({ valor: formatDuracaoCard(d.duracaoS), rotulo: 'DURAÇÃO' });
  if (d.kcal !== null) n.push({ valor: `${d.kcal} KCAL`, rotulo: 'CALORIAS' });
  return n;
}

export function rotuloAcessivelCard(d: CardioParaCompartilhar, fundo: FundoCard): string {
  const nome = rotuloModalidade(d.tipo).toLowerCase();
  const com = fundo === 'mapa' ? 'com o mapa do trajeto' : 'com foto';
  const tempo = formatDuracaoCard(d.duracaoS);
  const medida = d.distanciaM !== null ? `${formatDistanciaKmValor(d.distanciaM)} km em ${tempo}` : tempo;
  const kcal = d.kcal !== null ? `, ${d.kcal} kcal` : '';
  return `Card da ${nome} ${com}: ${medida}${kcal}`;
}

export type MedidasCard = {
  largura: number;
  altura: number;
  margem: number;
  margemBase: number;
  logo: number;
  marcaFonte: number;
  tituloFonte: number;
  numeroFonte: number;
  rotuloFonte: number;
  rotaLargura: number;
  faixaAltura: number;
  rotaBrancaHalo: number;
  rotaBranca: number;
  rotaVerdeHalo: number;
  rotaVerde: number;
  areaRotaMapa: { x: number; y: number; largura: number; altura: number };
};

/** Todas as medidas do card em dp, escaladas por larguraDp / 360 a partir da POC. */
export function medidasCard(formato: FormatoCard, larguraDp: number): MedidasCard {
  const k = larguraDp / LARGURA_REFERENCIA;
  const story = formato === 'story';
  const altura = larguraDp * (story ? 16 / 9 : 5 / 4);
  const margem = 14 * k;
  const areaAltura = altura * 0.58;
  const centroY = altura * (story ? 0.41 : 0.4);
  return {
    largura: larguraDp,
    altura,
    margem,
    margemBase: (story ? 16 : 14) * k,
    logo: 28 * k,
    marcaFonte: 15 * k,
    tituloFonte: 17 * k,
    numeroFonte: 21 * k,
    rotuloFonte: 9.5 * k,
    rotaLargura: larguraDp * (story ? 0.24 : 0.4),
    faixaAltura: (story ? 150 : 118) * k,
    rotaBrancaHalo: 5.5 * k,
    rotaBranca: 2.6 * k,
    // Contorno escuro fino (não brilho): a linha fica nítida sobre o mapa.
    rotaVerdeHalo: 6 * k,
    rotaVerde: 4 * k,
    areaRotaMapa: {
      x: margem * 2,
      y: centroY - areaAltura / 2,
      largura: larguraDp - margem * 4,
      altura: areaAltura,
    },
  };
}

export const FOTO_STORY = { focoY: 0.5, zoom: 1.15 } as const;
export const FOTO_FEED = { focoY: 0.72, zoom: 1.03 } as const;

/** "Cover" com zoom e foco vertical, para um Image absoluto; nunca mostra borda. */
export function enquadrarFoto(e: {
  fotoLargura: number;
  fotoAltura: number;
  quadroLargura: number;
  quadroAltura: number;
  focoY: number;
  zoom: number;
}): { width: number; height: number; left: number; top: number } {
  const { fotoLargura, fotoAltura, quadroLargura, quadroAltura } = e;
  if (!(fotoLargura > 0) || !(fotoAltura > 0)) {
    return { width: quadroLargura, height: quadroAltura, left: 0, top: 0 };
  }
  const zoom = valido(e.zoom) && e.zoom > 1 ? e.zoom : 1;
  const foco = valido(e.focoY) ? Math.min(1, Math.max(0, e.focoY)) : 0.5;
  const escala = Math.max(quadroLargura / fotoLargura, quadroAltura / fotoAltura) * zoom;
  const width = fotoLargura * escala;
  const height = fotoAltura * escala;
  const left = (quadroLargura - width) / 2;
  const top = Math.min(0, Math.max(quadroAltura - height, quadroAltura / 2 - foco * height));
  return { width, height, left, top };
}

export type LimitesMapa = { norte: number; sul: number; leste: number; oeste: number };

const mercator = (latGraus: number): number => Math.log(Math.tan(Math.PI / 4 + (latGraus * Math.PI) / 360));

/** Projeta a rota sobre o snapshot do mapa (x linear na longitude, y em Mercator, norte em cima). */
export function projetarNoMapa(
  pontos: Ponto[],
  limites: LimitesMapa,
  largura: number,
  altura: number,
): { x: number; y: number }[] {
  const dLng = limites.leste - limites.oeste;
  const yNorte = mercator(limites.norte);
  const dY = yNorte - mercator(limites.sul);
  return pontos.map((p) => ({
    x: dLng !== 0 ? ((p.lng - limites.oeste) / dLng) * largura : largura / 2,
    y: dY !== 0 ? ((yNorte - mercator(p.lat)) / dY) * altura : altura / 2,
  }));
}

/** Opções do captureRef: o tamanho em dp × pixelRatio resulta em 1080 px de largura. */
export function opcoesCaptura(formato: FormatoCard, pixelRatio: number) {
  const r = valido(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  return {
    format: 'png' as const,
    quality: 1,
    result: 'tmpfile' as const,
    width: ARTE[formato].largura / r,
    height: ARTE[formato].altura / r,
  };
}
