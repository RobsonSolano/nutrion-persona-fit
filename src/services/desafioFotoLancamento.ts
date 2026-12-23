import * as FileSystem from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { supabase } from './supabase';
import { FotoPesadaError } from './desafioCapa';
import { BUCKET_MIDIA, cabeNoBucket, FORMATO_FILTRO, qualidadeDaTentativa } from '@/lib/desafioMidia';
import { acoesLancamento, LANCAMENTO_QUALIDADE } from '@/lib/desafioFotoLancamento';
import { ImageTooLargeError, MAX_INPUT_BYTES } from '@/lib/imageCompress';
import { captureError } from '@/lib/sentry';
import { readFileAsArrayBuffer, readFileAsBase64 } from '@/lib/uploadFile';

const QUALIDADE_JPEG_FILTRO = 0.7;

export type FotoLancamentoPronta = {
  /** WebP já reduzida: é o arquivo que sobe. */
  uri: string;
  bytes: number;
  base64Filtro: string;
  mimeFiltro: 'image/webp' | 'image/jpeg';
};

async function tamanhoDe(uri: string): Promise<number | null> {
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists ? (info.size ?? null) : null;
}

/** Reduz e converte para WebP (a reexportação descarta o EXIF, inclusive o GPS). */
export async function prepararFotoLancamento(
  uri: string,
  largura: number,
  altura: number,
): Promise<FotoLancamentoPronta> {
  const original = await tamanhoDe(uri).catch(() => null);
  if (original !== null && original > MAX_INPUT_BYTES) throw new ImageTooLargeError(original);

  const acoes = acoesLancamento(largura, altura);
  const exportar = async (compress: number) => {
    const saida = await manipulateAsync(uri, acoes, { compress, format: SaveFormat.WEBP });
    const bytes = await tamanhoDe(saida.uri);
    if (bytes === null) throw new Error('Falha ao processar a imagem.');
    return { uri: saida.uri, bytes };
  };

  let foto = await exportar(LANCAMENTO_QUALIDADE);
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

/** Sobe a foto. Nunca sobrescreve: o bucket não tem policy de update para lançamento. */
export async function enviarFotoLancamento(path: string, uri: string): Promise<void> {
  const buffer = await readFileAsArrayBuffer(uri);
  const { error } = await supabase.storage
    .from(BUCKET_MIDIA)
    .upload(path, buffer, { contentType: 'image/webp', upsert: false });
  if (error) throw error;
}

/** Copia a foto já enviada para a pasta de outro desafio ("Lançar em"). */
export async function copiarFotoLancamento(de: string, para: string): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET_MIDIA).copy(de, para);
  if (error) throw error;
}

/** Melhor esforço, nunca lança: o que sobrar sai na limpeza do fim do desafio. */
export async function apagarFotoLancamento(path: string): Promise<void> {
  try {
    const { error } = await supabase.storage.from(BUCKET_MIDIA).remove([path]);
    if (error) throw error;
  } catch (e) {
    captureError(e, { acao: 'desafio-lancamento-foto-apagar' });
  }
}
