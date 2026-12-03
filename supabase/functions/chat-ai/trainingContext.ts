// Contexto de treino para o chat: quais são os treinos do plano e qual foi o
// último feito. Sem isso o chat não sabia responder "qual treino faço hoje?".
//
// Compacto de propósito (pedido do dev): só nome do treino → nomes dos
// exercícios, sem séries/reps/carga. ~200 tokens para um plano de 3 treinos.
// Lógica pura, sem imports Deno: roda no vitest.

const MAX_TREINOS = 7;
const MAX_EXERCICIOS = 12;
const MAX_NOME = 60;

export type RoutineForChat = {
  name: string;
  sort_order: number | null;
  created_at: string;
  workout_routine_exercises: { exercise_name: string; sort_order: number | null }[] | null;
};

export type LastSessionForChat = { routine_name: string; day: string } | null;

/** Nome de treino/exercício é texto livre do usuário: uma linha só, curto. */
function limpo(nome: string): string {
  return nome.replace(/\s+/g, ' ').trim().slice(0, MAX_NOME);
}

function quandoFoi(day: string, todayBR: string): string {
  const dias = Math.round((Date.parse(todayBR) - Date.parse(day)) / 86_400_000);
  if (dias <= 0) return 'hoje';
  if (dias === 1) return 'ontem';
  return `há ${dias} dias`;
}

/** Linhas para o bloco "Contexto do usuário" do chat. */
export function formatTrainingContext(
  routines: RoutineForChat[],
  lastSession: LastSessionForChat,
  todayBR: string,
): string[] {
  const linhas: string[] = [];

  const ordenadas = [...routines]
    .sort(
      (a, b) =>
        (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.created_at.localeCompare(b.created_at),
    )
    .slice(0, MAX_TREINOS);

  if (ordenadas.length === 0) {
    linhas.push('- Treinos do plano: nenhum cadastrado.');
  } else {
    const plano: Record<string, string[]> = {};
    for (const r of ordenadas) {
      plano[limpo(r.name)] = [...(r.workout_routine_exercises ?? [])]
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        .slice(0, MAX_EXERCICIOS)
        .map((e) => limpo(e.exercise_name));
    }
    linhas.push(`- Treinos do plano (nome → exercícios): ${JSON.stringify(plano)}`);
  }

  linhas.push(
    lastSession
      ? `- Último treino feito: "${limpo(lastSession.routine_name)}" (${quandoFoi(lastSession.day, todayBR)})`
      : '- Último treino feito: nenhum registrado.',
  );

  if (ordenadas.length > 0) {
    linhas.push(
      '- Se perguntarem qual treino fazer, sugira o próximo da lista depois do último feito (a lista é um ciclo) e cite os exercícios dele.',
    );
  }
  return linhas;
}
