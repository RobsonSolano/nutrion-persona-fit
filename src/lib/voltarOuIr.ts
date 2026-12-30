import type { Href } from 'expo-router';

/** Volta na pilha; se não há para onde voltar (abriu por link), vai para a rota de reserva. */
export function voltarOuIr(
  router: { canGoBack: () => boolean; back: () => void; replace: (rota: Href) => void },
  rota: string,
) {
  if (router.canGoBack()) router.back();
  else router.replace(rota as Href);
}
