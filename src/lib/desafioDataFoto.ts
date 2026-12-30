// Data e nome da foto do lançamento (DS-73), lidos na escolha, antes de virar WebP.
// Regra pura. O EXIF traz GPS: daqui só saem a data e o nome do arquivo.
import { diaLocalDoDesafio, instanteNoFuso } from './challengePeriods';

export const MSG_AVISO_DATA_FOTO =
  'A data da foto e o lançamento não batem. Você pode prosseguir, mas poderá não receber pontuação.';
export const SELO_DATA_FOTO = 'Data da foto diferente';

/** Limite da coluna `photo_original_name`. */
const NOME_MAX = 255;

export type MetaFoto = { takenAt: string | null; nomeOriginal: string | null };

type Exif = Record<string, unknown>;

const DATA_EXIF = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const OFFSET_EXIF = /^([+-])(\d{2}):?(\d{2})$/;

/** Tag no primeiro nível ou, por garantia, nos blocos '{Exif}' e '{TIFF}'. */
function tag(exif: Exif, nome: string): unknown {
  for (const bloco of [exif, exif['{Exif}'], exif['{TIFF}']]) {
    const valor = (bloco as Exif | null | undefined)?.[nome];
    if (valor !== undefined && valor !== null) return valor;
  }
  return undefined;
}

/** Deslocamento em minutos de '-03:00', '-0300' ou 'Z'; inválido → null. */
function minutosDoOffset(valor: unknown): number | null {
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  if (texto === 'Z') return 0;
  const m = OFFSET_EXIF.exec(texto);
  if (!m) return null;
  const horas = Number(m[2]);
  const minutos = Number(m[3]);
  if (horas > 14 || minutos > 59) return null;
  return (m[1] === '-' ? -1 : 1) * (horas * 60 + minutos);
}

/**
 * Instante ISO em que a foto foi tirada: `DateTimeOriginal` (ou `DateTime`, se
 * faltar) com `OffsetTimeOriginal`; sem offset, a hora é a do fuso do desafio.
 */
export function lerDataExif(exif: Exif | null | undefined, fuso: string): string | null {
  if (!exif) return null;
  const texto = tag(exif, 'DateTimeOriginal') ?? tag(exif, 'DateTime');
  if (typeof texto !== 'string') return null;
  const m = DATA_EXIF.exec(texto.trim());
  if (!m) return null;
  const [ano, mes, dia, hora, minuto, segundo] = m.slice(1).map(Number);
  // Date.UTC "arredonda" 30/02 para março: confere se o dia existe.
  const calendario = new Date(Date.UTC(ano, mes - 1, dia));
  if (ano < 1900 || calendario.getUTCMonth() !== mes - 1 || calendario.getUTCDate() !== dia) return null;
  if (hora > 23 || minuto > 59 || segundo > 59) return null;

  const offset = minutosDoOffset(tag(exif, 'OffsetTimeOriginal'));
  const instante =
    offset === null
      ? instanteNoFuso(`${m[1]}-${m[2]}-${m[3]}`, hora, minuto, segundo, fuso)
      : new Date(Date.UTC(ano, mes - 1, dia, hora, minuto - offset, segundo));
  return instante.toISOString();
}

/** `fileName` do picker sem as bordas, cortado no limite do banco; vazio → null. */
export function nomeOriginalDaFoto(fileName: string | null | undefined): string | null {
  const nome = fileName?.trim();
  if (!nome) return null;
  // Por caractere (como o `left` do SQL), para não partir um emoji.
  return Array.from(nome).slice(0, NOME_MAX).join('');
}

export function metaDaFoto(
  asset: { exif?: Exif | null; fileName?: string | null },
  fuso: string,
): MetaFoto {
  return { takenAt: lerDataExif(asset.exif, fuso), nomeOriginal: nomeOriginalDaFoto(asset.fileName) };
}

/**
 * A foto é de um dia diferente do dia do lançamento, no fuso do desafio?
 * Mesma regra de `_challenge_data_foto_diferente` no SQL. Sem data = não.
 */
export function dataFotoDiferente(takenAt: string | null, diaIso: string, fuso: string): boolean {
  if (!takenAt) return false;
  const instante = new Date(takenAt);
  if (Number.isNaN(instante.getTime())) return false;
  return diaLocalDoDesafio(instante, fuso) !== diaIso;
}
