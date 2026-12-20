// "Gerar novo treino" (spec 2026-12-18-gerar-novo-treino): regras puras do app.
// O servidor (edge function generate-workout) é a autoridade da cota e do papel.
import { DailyLimitError, parseDailyLimit } from './dailyLimit';

export type GenerateWorkoutMode = 'full' | 'target';

/** GN-01: só o usuário comum gera. Espelha o 403 da edge function; aluno
 *  recebe do professor, que gera pela ficha do aluno. */
export function canGenerateWorkout(role: string | null | undefined): boolean {
  return role === 'comum';
}

/** GN-03: só o treino completo substitui; alvo específico só adiciona. */
export function needsReplaceConfirm(mode: GenerateWorkoutMode, activeRoutines: number): boolean {
  return mode === 'full' && activeRoutines > 0;
}

/** Converte a resposta de erro da edge function no erro que a tela mostra. */
export function generateWorkoutError(status: number, bodyText: string): Error | DailyLimitError {
  const limit = parseDailyLimit(status, bodyText);
  if (limit) return limit;
  try {
    const b = JSON.parse(bodyText);
    if (typeof b?.detail === 'string' && b.detail) return new Error(b.detail);
  } catch {
    // body não-JSON
  }
  return new Error(`Não consegui gerar o treino agora (${status}). Tenta de novo daqui a pouco.`);
}

/** GN-05: aviso amigável de limite diário (mesmo texto no check proativo e no 429). */
export const workoutLimitAlert = (limit: number) =>
  ({
    title: 'Treino de hoje garantido ✅',
    message:
      limit === 1
        ? 'Você já gerou seu treino de hoje. Amanhã libera de novo — bora treinar com o que já tem! 💪'
        : `Você já gerou ${limit} treinos hoje. Amanhã libera de novo — bora treinar com o que já tem! 💪`,
    type: 'info',
  }) as const;
