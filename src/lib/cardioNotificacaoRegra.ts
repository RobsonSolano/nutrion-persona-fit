// Regra pura: pedir ou não a permissão de notificação ao iniciar o cárdio GPS.
// No Android 13+ o foreground service da gravação roda sem ela, mas a notificação fixa
// ("Corrida em andamento") não aparece. No iOS a gravação não usa notificação.

export type PermissaoNotificacao = { granted: boolean; canAskAgain: boolean };

export function devePedirNotificacaoGps(so: string, permissao: PermissaoNotificacao): boolean {
  return so === 'android' && !permissao.granted && permissao.canAskAgain;
}
