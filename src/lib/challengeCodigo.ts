// Código de convite do desafio (8 caracteres, sem 0/O/1/I) e texto do convite.
// Puro: quem compartilha (Share) e quem consulta o servidor ficam fora daqui.
import { PLAY_WEB_URL } from '@/lib/playStore';

export const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TAMANHO_CODIGO = 8;
export const APP_STORE_URL = 'https://apps.apple.com/app/id6832984989';

/** Maiúsculas, sem espaço, hífen nem qualquer caractere que não seja letra/número. */
export function normalizarCodigo(texto: string | null | undefined): string {
  return (texto ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** 8 caracteres, todos do alfabeto (aceita o texto cru: normaliza antes). */
export function codigoCompleto(texto: string | null | undefined): boolean {
  const c = normalizarCodigo(texto);
  return (
    c.length === TAMANHO_CODIGO &&
    [...c].every((ch) => ALFABETO_CODIGO.includes(ch))
  );
}

/** 'ABCD2345' → 'ABCD 2345' (só para exibir). */
export function formatarCodigo(texto: string | null | undefined): string {
  const c = normalizarCodigo(texto);
  return c.length > 4 ? `${c.slice(0, 4)} ${c.slice(4)}` : c;
}

/** Deep link do app: `nutrion://desafio/entrar?c=CODIGO`. */
export function linkConvite(codigo: string): string {
  return `nutrion://desafio/entrar?c=${normalizarCodigo(codigo)}`;
}

/** Mensagem do compartilhamento nativo (o "Copiar" do Share já cobre a área de transferência). */
export function textoConvite({
  nomeDesafio,
  codigo,
}: {
  nomeDesafio: string;
  codigo: string;
}): string {
  return [
    `Entre no desafio "${nomeDesafio}" no Persona Fit!`,
    '',
    `Código: ${formatarCodigo(codigo)}`,
    `Abrir no app: ${linkConvite(codigo)}`,
    '',
    'Ainda não tem o app?',
    `Android: ${PLAY_WEB_URL}`,
    `iPhone: ${APP_STORE_URL}`,
  ].join('\n');
}

/** Valor do `?c=` do deep link (expo-router pode entregar lista): normalizado e limitado a 8. */
export function codigoDoParametro(param: string | string[] | null | undefined): string {
  const bruto = Array.isArray(param) ? param[0] : param;
  return normalizarCodigo(bruto).slice(0, TAMANHO_CODIGO);
}
