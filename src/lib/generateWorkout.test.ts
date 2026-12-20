import { describe, expect, it } from 'vitest';
import { DailyLimitError } from './dailyLimit';
import {
  canGenerateWorkout,
  generateWorkoutError,
  needsReplaceConfirm,
  workoutLimitAlert,
} from './generateWorkout';

describe('generateWorkout', () => {
  it('GN01 só o usuário comum gera (mesma regra do servidor)', () => {
    expect(canGenerateWorkout('comum')).toBe(true);
    expect(canGenerateWorkout('aluno')).toBe(false);
    expect(canGenerateWorkout('professor')).toBe(false);
    expect(canGenerateWorkout(undefined)).toBe(false);
  });

  it('GN03 treino completo com treino ativo pede confirmação; alvo nunca', () => {
    expect(needsReplaceConfirm('full', 3)).toBe(true);
    expect(needsReplaceConfirm('full', 0)).toBe(false);
    expect(needsReplaceConfirm('target', 3)).toBe(false);
  });

  it('GN05 429 daily_limit vira DailyLimitError com o limite do servidor', () => {
    const e = generateWorkoutError(429, JSON.stringify({ error: 'daily_limit', limit: 2 }));
    expect(e).toBeInstanceOf(DailyLimitError);
    expect((e as DailyLimitError).limit).toBe(2);
  });

  it('GN05 aviso de limite fala em 1 treino ou em N treinos', () => {
    expect(workoutLimitAlert(1).message).toContain('seu treino de hoje');
    expect(workoutLimitAlert(2).message).toContain('2 treinos');
    expect(workoutLimitAlert(2).type).toBe('info');
  });

  it('GN04 erro com detail do servidor mostra o detail', () => {
    const e = generateWorkoutError(
      422,
      JSON.stringify({ error: 'target_blocked', detail: 'Esse alvo usa as pernas.' }),
    );
    expect(e).not.toBeInstanceOf(DailyLimitError);
    expect(e.message).toBe('Esse alvo usa as pernas.');
  });

  it('GN04 corpo que não é JSON vira mensagem genérica com o status', () => {
    expect(generateWorkoutError(500, '<html>').message).toContain('500');
  });
});
