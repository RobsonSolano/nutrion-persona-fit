import { describe, it, expect } from 'vitest';
import {
  buildExerciseRow,
  defaultRequiresLowerLimbs,
  exerciseRequestBadge,
  findDuplicateExercise,
  initialVisibility,
  isOwnApprovedExercise,
  isReadOnlyForCoach,
  shouldRefreshPending,
  normalizeExerciseName,
  validateExerciseForm,
  type ExerciseFormValues,
} from './exercisePayload';
import type { Exercise } from '@/types/database';

const base: ExerciseFormValues = {
  name: 'Supino Ravi',
  groupId: 'group-peito',
  modality: 'musculacao',
  equipment: 'Barra',
  visibility: 'exclusivo',
  videoUrl: '',
  requiresLowerLimbs: false,
};

function exercise(over: Partial<Exercise>): Exercise {
  return {
    id: 'ex-1',
    group_id: 'group-peito',
    name: 'Supino reto',
    equipment: null,
    is_compound: null,
    image_urls: null,
    video_url: null,
    modality: 'musculacao',
    owner_id: null,
    visibility: 'publico',
    requires_lower_limbs: false,
    description: null,
    muscle_focus: [],
    movement_pattern: null,
    needs_gym: null,
    finisher_ok: false,
    priority: null,
    classified_manually: false,
    archived_at: null,
    public_request_status: null,
    public_requested_at: null,
    public_reviewed_at: null,
    public_review_note: null,
    created_by: null,
    ...over,
  };
}

describe('normalizeExerciseName', () => {
  it('ignora caixa, acento e espaço duplicado', () => {
    expect(normalizeExerciseName('  Supino   RETO (Barra) ')).toBe(
      'supino reto (barra)',
    );
    expect(normalizeExerciseName('Rosca Direta')).toBe(
      normalizeExerciseName('rosca dirêta'),
    );
  });
});

describe('findDuplicateExercise', () => {
  const catalog = [exercise({ id: 'a', name: 'Supino reto' })];

  it('acha duplicata ignorando caixa e acento', () => {
    expect(findDuplicateExercise('SUPINO RÉTO', 'group-peito', catalog)?.id).toBe(
      'a',
    );
  });

  it('não acusa duplicata em grupo diferente', () => {
    expect(findDuplicateExercise('Supino reto', 'group-costas', catalog)).toBeNull();
  });

  it('devolve null quando não existe', () => {
    expect(findDuplicateExercise('Supino Ravi', 'group-peito', catalog)).toBeNull();
  });

  it('ignora o próprio exercício em modo edição', () => {
    // Sem isso, editar o "Supino reto" sem mudar o nome acusaria ele mesmo.
    expect(
      findDuplicateExercise('Supino reto', 'group-peito', catalog, 'a'),
    ).toBeNull();
  });
});

describe('validateExerciseForm', () => {
  it('aceita form mínimo válido', () => {
    expect(validateExerciseForm(base)).toEqual([]);
  });

  it('exige nome', () => {
    expect(validateExerciseForm({ ...base, name: '   ' })).toEqual([
      { field: 'name', message: 'Dá um nome pro exercício.' },
    ]);
  });

  it('exige nome com pelo menos 3 caracteres', () => {
    expect(validateExerciseForm({ ...base, name: 'ab' })[0].field).toBe('name');
  });

  it('rejeita nome absurdamente longo', () => {
    // exercises.name não tem check de tamanho, mas o picker fica ilegível.
    expect(validateExerciseForm({ ...base, name: 'x'.repeat(81) })[0].field).toBe(
      'name',
    );
  });

  it('exige grupo muscular', () => {
    expect(validateExerciseForm({ ...base, groupId: '' })).toEqual([
      { field: 'groupId', message: 'Escolhe o grupo muscular.' },
    ]);
  });

  it('rejeita URL de vídeo inválida', () => {
    expect(
      validateExerciseForm({ ...base, videoUrl: 'https://vimeo.com/1' }),
    ).toEqual([{ field: 'videoUrl', message: 'Link do YouTube inválido.' }]);
  });

  it('aceita URL de vídeo vazia (campo opcional)', () => {
    expect(validateExerciseForm({ ...base, videoUrl: '  ' })).toEqual([]);
  });

  it('acumula mais de um erro', () => {
    const errs = validateExerciseForm({ ...base, name: '', groupId: '' });
    expect(errs.map((e) => e.field)).toEqual(['name', 'groupId']);
  });
});

describe('defaultRequiresLowerLimbs', () => {
  // Default vem da distribuição real do catálogo (medida em 2026-08-26):
  // legs 50/50 exigem perna, cardio 33/36, core 30/37, full_body 26/40 —
  // contra chest 0/25, biceps 0/14, triceps 0/13, back 8/32, shoulders 3/23.
  it('grupos majoritariamente de perna começam marcados como Sim', () => {
    for (const slug of ['legs', 'cardio', 'full_body', 'core']) {
      expect(defaultRequiresLowerLimbs(slug)).toBe(true);
    }
  });

  it('grupos de tronco e braço começam como Não', () => {
    for (const slug of ['chest', 'back', 'shoulders', 'biceps', 'triceps']) {
      expect(defaultRequiresLowerLimbs(slug)).toBe(false);
    }
  });

  it('grupo desconhecido cai no lado seguro (Sim)', () => {
    expect(defaultRequiresLowerLimbs('grupo_novo')).toBe(true);
    expect(defaultRequiresLowerLimbs(null)).toBe(true);
  });
});

describe('buildExerciseRow', () => {
  it('monta a linha com dono, visibilidade e imagens', () => {
    expect(
      buildExerciseRow({
        values: base,
        ownerId: 'coach-1',
        imageUrls: ['https://cdn/0.jpg', 'https://cdn/1.jpg'],
      }),
    ).toEqual({
      group_id: 'group-peito',
      name: 'Supino Ravi',
      equipment: 'Barra',
      modality: 'musculacao',
      owner_id: 'coach-1',
      visibility: 'exclusivo',
      video_url: null,
      image_urls: ['https://cdn/0.jpg', 'https://cdn/1.jpg'],
      requires_lower_limbs: false,
    });
  });

  it('trima o nome e manda equipamento vazio como null', () => {
    const row = buildExerciseRow({
      values: { ...base, name: '  Supino Ravi  ', equipment: '   ' },
      ownerId: 'coach-1',
      imageUrls: [],
    });
    expect(row.name).toBe('Supino Ravi');
    expect(row.equipment).toBeNull();
  });

  it('manda image_urls como null quando não há imagem', () => {
    expect(
      buildExerciseRow({ values: base, ownerId: 'coach-1', imageUrls: [] })
        .image_urls,
    ).toBeNull();
  });

  it('normaliza a URL do vídeo', () => {
    expect(
      buildExerciseRow({
        values: { ...base, videoUrl: 'youtu.be/dQw4w9WgXcQ' },
        ownerId: 'coach-1',
        imageUrls: [],
      }).video_url,
    ).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  it('carrega o requires_lower_limbs escolhido no form', () => {
    expect(
      buildExerciseRow({
        values: { ...base, requiresLowerLimbs: true },
        ownerId: 'coach-1',
        imageUrls: [],
      }).requires_lower_limbs,
    ).toBe(true);
  });
});

describe('exerciseRequestBadge', () => {
  it('pendente mostra "Em análise"', () => {
    expect(
      exerciseRequestBadge(exercise({ public_request_status: 'pendente' })),
    ).toEqual({ label: 'Em análise' });
  });

  it('recusado mostra "Recusado" com o motivo', () => {
    expect(
      exerciseRequestBadge(
        exercise({
          public_request_status: 'recusado',
          public_review_note: 'Nome confuso',
        }),
      ),
    ).toEqual({ label: 'Recusado', note: 'Nome confuso' });
  });

  it('recusado sem motivo devolve note null', () => {
    expect(
      exerciseRequestBadge(exercise({ public_request_status: 'recusado' })),
    ).toEqual({ label: 'Recusado', note: null });
  });

  it('aprovado, sem pedido ou sem exercício não dão selo', () => {
    expect(
      exerciseRequestBadge(exercise({ public_request_status: 'aprovado' })),
    ).toBeNull();
    expect(exerciseRequestBadge(exercise({}))).toBeNull();
    expect(exerciseRequestBadge(null)).toBeNull();
    expect(exerciseRequestBadge(undefined)).toBeNull();
  });
});

describe('initialVisibility', () => {
  it('pedido pendente abre com Público marcado', () => {
    expect(
      initialVisibility(
        exercise({
          visibility: 'exclusivo',
          public_request_status: 'pendente',
        }),
      ),
    ).toBe('publico');
  });

  it('exercício já público continua público', () => {
    expect(initialVisibility(exercise({ visibility: 'publico' }))).toBe(
      'publico',
    );
  });

  it('recusado, privado ou cadastro novo abrem como privado', () => {
    expect(
      initialVisibility(
        exercise({
          visibility: 'exclusivo',
          public_request_status: 'recusado',
        }),
      ),
    ).toBe('exclusivo');
    expect(initialVisibility(exercise({ visibility: 'exclusivo' }))).toBe(
      'exclusivo',
    );
    expect(initialVisibility(null)).toBe('exclusivo');
  });
});

describe('buildExerciseRow: cancelamento do pedido', () => {
  const linha = (over: Partial<ExerciseFormValues>) =>
    buildExerciseRow({
      values: { ...base, ...over },
      ownerId: 'coach-1',
      imageUrls: [],
    });

  it('Privado num pendente cancela o pedido', () => {
    const row = linha({
      visibility: 'exclusivo',
      previousRequestStatus: 'pendente',
    });
    expect(row.public_request_status).toBeNull();
    expect('public_request_status' in row).toBe(true);
  });

  it('não manda a coluna nos outros casos', () => {
    const casos: Partial<ExerciseFormValues>[] = [
      {},
      { previousRequestStatus: null },
      { previousRequestStatus: 'recusado' },
      { previousRequestStatus: 'aprovado' },
      { visibility: 'publico', previousRequestStatus: 'pendente' },
      { visibility: 'publico', previousRequestStatus: 'recusado' },
      { visibility: 'publico' },
    ];
    for (const caso of casos) {
      expect('public_request_status' in linha(caso)).toBe(false);
    }
  });
});

describe('isReadOnlyForCoach', () => {
  it('exercício do próprio professor é editável', () => {
    expect(
      isReadOnlyForCoach(exercise({ owner_id: 'coach-1' }), 'coach-1'),
    ).toBe(false);
  });

  it('aprovado (sem dono) e de outro professor são só leitura', () => {
    expect(isReadOnlyForCoach(exercise({ owner_id: null }), 'coach-1')).toBe(
      true,
    );
    expect(
      isReadOnlyForCoach(exercise({ owner_id: 'coach-2' }), 'coach-1'),
    ).toBe(true);
    expect(isReadOnlyForCoach(exercise({ owner_id: null }), undefined)).toBe(
      true,
    );
  });

  it('cadastro novo nunca é só leitura', () => {
    expect(isReadOnlyForCoach(null, 'coach-1')).toBe(false);
    expect(isReadOnlyForCoach(undefined, undefined)).toBe(false);
  });
});

describe('isOwnApprovedExercise', () => {
  const aprovado = exercise({
    owner_id: null,
    created_by: 'coach-1',
    public_request_status: 'aprovado',
  });

  it('aprovado criado pelo professor', () => {
    expect(isOwnApprovedExercise(aprovado, 'coach-1')).toBe(true);
  });

  it('não vale para outro professor, sem usuário ou sem aprovação', () => {
    expect(isOwnApprovedExercise(aprovado, 'coach-2')).toBe(false);
    expect(isOwnApprovedExercise(aprovado, undefined)).toBe(false);
    expect(
      isOwnApprovedExercise(
        { ...aprovado, public_request_status: 'pendente' },
        'coach-1',
      ),
    ).toBe(false);
  });
});

describe('shouldRefreshPending', () => {
  const pendente = [{ public_request_status: 'pendente' }] as Exercise[];
  const aprovado = [{ public_request_status: 'aprovado' }] as Exercise[];

  it('recarrega só com pedido pendente e lista não recém-buscada', () => {
    expect(shouldRefreshPending(pendente, 0, 60_000)).toBe(true);
    expect(shouldRefreshPending(pendente, 55_000, 60_000)).toBe(false);
    expect(shouldRefreshPending(aprovado, 0, 60_000)).toBe(false);
    expect(shouldRefreshPending(undefined, 0, 60_000)).toBe(false);
  });
});
