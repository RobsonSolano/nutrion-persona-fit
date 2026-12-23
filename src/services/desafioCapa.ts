import * as FileSystem from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { supabase } from './supabase';
import {
  acoesCapa,
  BUCKET_MIDIA,
  cabeNoBucket,
  caminhoCapa,
  CAPA_QUALIDADE,
  FORMATO_FILTRO,
  qualidadeDaTentativa,
} from '@/lib/desafioMidia';
import { ImageTooLargeError, MAX_INPUT_BYTES } from '@/lib/imageCompress';
import { captureError } from '@/lib/sentry';
import { readFileAsArrayBuffer, readFileAsBase64 } from '@/lib/uploadFile';

/** Quanto o app espera o filtro antes de publicar (DS-22). */
const LIMITE_FILTRO_MS = 15_000;
const QUALIDADE_JPEG_FILTRO = 0.7;

/** A foto não coube no bucket nem com a qualidade menor. */
export class FotoPesadaError extends Error {
  constructor() {
    super('A foto ficou pesada demais. Tente outra.');
    this.name = 'FotoPesadaError';
  }
}

export type FotoCapaPronta = {
  /** WebP já recortada e reduzida: é o arquivo que sobe. */
  uri: string;
  bytes: number;
  base64Filtro: string;
  mimeFiltro: 'image/webp' | 'image/jpeg';
};

async function tamanhoDe(uri: string): Promise<number | null> {
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists ? (info.size ?? null) : null;
}

/** Recorta em 16:9, reduz e converte para WebP (a reexportação descarta o EXIF). */
export async function prepararFotoCapa(
  uri: string,
  largura: number,
  altura: number,
): Promise<FotoCapaPronta> {
  const original = await tamanhoDe(uri).catch(() => null);
  if (original !== null && original > MAX_INPUT_BYTES) throw new ImageTooLargeError(original);

  const acoes = acoesCapa(largura, altura);
  const exportar = async (compress: number) => {
    const saida = await manipulateAsync(uri, acoes, { compress, format: SaveFormat.WEBP });
    const bytes = await tamanhoDe(saida.uri);
    if (bytes === null) throw new Error('Falha ao processar a imagem.');
    return { uri: saida.uri, bytes };
  };

  let foto = await exportar(CAPA_QUALIDADE);
  const segunda = qualidadeDaTentativa(foto.bytes);
  if (segunda !== null) foto = await exportar(segunda);
  if (!cabeNoBucket(foto.bytes)) throw new FotoPesadaError();

  if (FORMATO_FILTRO === 'jpeg') {
    const copia = await manipulateAsync(uri, acoes, {
      compress: QUALIDADE_JPEG_FILTRO,
      format: SaveFormat.JPEG,
      base64: true,
    });
    return { ...foto, base64Filtro: copia.base64 ?? '', mimeFiltro: 'image/jpeg' };
  }
  return { ...foto, base64Filtro: await readFileAsBase64(foto.uri), mimeFiltro: 'image/webp' };
}

/** Pré-filtro de nudez. Nunca lança: qualquer falha ou demora devolve `null`. */
export async function verificarFoto(
  base64: string,
  mime: FotoCapaPronta['mimeFiltro'],
): Promise<unknown> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  try {
    const limite = new Promise<null>((resolve) => {
      relogio = setTimeout(() => resolve(null), LIMITE_FILTRO_MS);
    });
    const chamada = supabase.functions
      .invoke('challenge-photo-check', { body: { image_base64: base64, mime } })
      .then(({ data, error }) => {
        if (error) throw error;
        return data as unknown;
      });
    return await Promise.race([chamada, limite]);
  } catch (e) {
    captureError(e, { acao: 'desafio-foto-filtro' });
    return null;
  } finally {
    clearTimeout(relogio);
  }
}

async function gravarCapa(challengeId: string, temFoto: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_challenge_cover', {
    p_challenge_id: challengeId,
    p_tem_foto: temFoto,
  });
  if (error) throw error;
}

/** Sobe a capa (caminho fixo, sobrescreve) e marca o desafio como tendo foto. */
export async function enviarCapa(challengeId: string, uri: string): Promise<void> {
  const buffer = await readFileAsArrayBuffer(uri);
  const { error } = await supabase.storage
    .from(BUCKET_MIDIA)
    .upload(caminhoCapa(challengeId), buffer, { contentType: 'image/webp', upsert: true });
  if (error) throw error;
  await gravarCapa(challengeId, true);
}

/** Volta para a capa pronta. Apagar o arquivo é melhor esforço: a limpeza do fim também apaga. */
export async function removerFotoCapa(challengeId: string): Promise<void> {
  await gravarCapa(challengeId, false);
  try {
    const { error } = await supabase.storage.from(BUCKET_MIDIA).remove([caminhoCapa(challengeId)]);
    if (error) throw error;
  } catch (e) {
    captureError(e, { acao: 'desafio-capa-apagar' });
  }
}
