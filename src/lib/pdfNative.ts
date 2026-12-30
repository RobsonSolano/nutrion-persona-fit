// Acesso aos módulos nativos do PDF. Eles só existem a partir do binário 1.7.0:
// pergunta antes se o módulo existe (requireOptionalNativeModule devolve null) e
// só então faz o require do pacote. try/catch em volta do require não protege
// (ver UpdateGate.tsx).
import { requireOptionalNativeModule } from 'expo';
import * as FileSystem from 'expo-file-system/legacy';
import { readFileAsBase64 } from './uploadFile';

/** Módulo próprio `modules/pdf-pages`. */
type PdfPagesModule = {
  getPageCount(uri: string): Promise<number>;
  renderPages(
    uri: string,
    options: { maxWidth: number; format: 'jpeg'; quality: number; pages?: number[] },
  ): Promise<{ uri: string; width: number; height: number; page: number }[]>;
};

export type PickedPdf = { uri: string; name: string; size: number };

let pickerFound: boolean | undefined;
let pdfPages: PdfPagesModule | null | undefined;

function pdfPagesModule(): PdfPagesModule | null {
  if (pdfPages === undefined) {
    pdfPages = requireOptionalNativeModule<PdfPagesModule>('PdfPages');
  }
  return pdfPages;
}

export function pdfImportAvailable(): boolean {
  if (pickerFound === undefined) {
    pickerFound = !!requireOptionalNativeModule('ExpoDocumentPicker');
  }
  return pickerFound;
}

export function pdfRenderAvailable(): boolean {
  return !!pdfPagesModule();
}

/** null = cancelou (ou build sem o seletor). O arquivo fica copiado no cache. */
export async function pickPdf(): Promise<PickedPdf | null> {
  if (!pdfImportAvailable()) return null;
  const DocumentPicker =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('expo-document-picker') as typeof import('expo-document-picker');
  const picked = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: true,
    multiple: false,
  });
  const asset = picked.canceled ? null : picked.assets?.[0];
  if (!asset) return null;
  let size = asset.size;
  if (size === undefined) {
    const info = await FileSystem.getInfoAsync(asset.uri);
    size = info.exists ? info.size : 0;
  }
  return { uri: asset.uri, name: asset.name, size };
}

export async function getPdfPageCount(uri: string): Promise<number | 'protegido' | null> {
  const mod = pdfPagesModule();
  if (!mod) return null;
  try {
    return await mod.getPageCount(uri);
  } catch (err) {
    return (err as { code?: unknown } | null)?.code === 'ERR_PDF_PASSWORD' ? 'protegido' : null;
  }
}

/** Páginas do PDF em JPEG (mesma largura e compressão das fotos). `uri` é o
 *  arquivo gerado, que quem chama apaga (CA-26). */
export async function renderPdfPages(
  uri: string,
  pages: number[],
): Promise<{ page: number; uri: string; base64: string }[]> {
  const mod = pdfPagesModule();
  if (!mod) throw new Error('PdfPages indisponível');
  // Sobras de um app morto no meio de uma importação anterior.
  await deleteCacheFiles([`${FileSystem.cacheDirectory}PdfPages/`]);
  const rendered = await mod.renderPages(uri, { maxWidth: 1280, format: 'jpeg', quality: 0.8, pages });
  try {
    const out: { page: number; uri: string; base64: string }[] = [];
    // Um de cada vez: várias páginas em base64 pesam na memória.
    for (const r of rendered) {
      out.push({ page: r.page, uri: r.uri, base64: await readFileAsBase64(r.uri) });
    }
    return out;
  } catch (err) {
    await deleteCacheFiles(rendered.map((r) => r.uri));
    throw err;
  }
}

/** Idempotente e nunca lança: é limpeza. */
export async function deleteCacheFiles(uris: string[]): Promise<void> {
  await Promise.all(
    uris.map(async (uri) => {
      try {
        await FileSystem.deleteAsync(uri, { idempotent: true });
      } catch {
        // O sistema limpa o cache depois.
      }
    }),
  );
}
