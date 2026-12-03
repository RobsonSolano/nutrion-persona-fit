-- =====================================================================
-- Persona Fit — Ajustes da classificação de exercícios
-- Segue 20261203180000_exercicios_classificacao.sql (já em produção).
--
-- 1. Trava: professor (ou qualquer usuário comum pela REST) não grava as
--    colunas de classificação. A policy `exercises_update_own` deixa o dono
--    atualizar a linha inteira; a trava descarta o que vier nessas colunas.
--    Admin (admin_upsert_exercise) e service_role passam direto.
-- 2. Padrão de movimento melhor em classify_exercise ("Leg press 45°" →
--    "leg press", não "leg"), espelho de movementPatternFromName() em
--    supabase/functions/_shared/planValidation.ts.
-- 3. Recalcula movement_pattern de quem está no automático.
--
-- Idempotente — pode rodar múltiplas vezes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Trava das colunas de classificação
-- ---------------------------------------------------------------------

-- Versão booleana do critério de _admin_assert(): não lança erro.
create or replace function public._is_admin_caller()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(public.is_admin(auth.uid()), false);
$$;

comment on function public._is_admin_caller() is
  'true se quem chama é admin (mesmo critério de _admin_assert, sem lançar erro).';

-- A trava vale só para usuário comum: papel authenticated/anon (pelo JWT; sem
-- JWT, pelo papel da sessão) que não é admin. service_role, migrations e SQL
-- direto (postgres, sem JWT) passam. Dentro de admin_upsert_exercise (security
-- definer) o JWT continua o do admin, então ele passa por _is_admin_caller().
--
-- INSERT: classified_manually = false; o trigger exercises_classify (que roda
-- DEPOIS — triggers do mesmo momento disparam em ordem alfabética do nome)
-- preenche o resto.
-- UPDATE: as colunas de classificação voltam ao valor de antes. Se o professor
-- mudou nome/equipamento/grupo/modalidade, exercises_classify recalcula em
-- seguida (a não ser que o admin tenha classificado à mão).
-- archived_at fica de fora (segue a regra que já tem).
create or replace function public._exercises_classification_guard_trg()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), current_user::text) not in ('authenticated', 'anon')
     or public._is_admin_caller() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.classified_manually := false;
  else
    new.muscle_focus := old.muscle_focus;
    new.movement_pattern := old.movement_pattern;
    new.needs_gym := old.needs_gym;
    new.finisher_ok := old.finisher_ok;
    new.priority := old.priority;
    new.classified_manually := old.classified_manually;
  end if;
  return new;
end;
$$;

revoke all on function public._exercises_classification_guard_trg() from public;

-- O nome começa com "exercises_a_" para ordenar antes de "exercises_classify":
-- se a trava rodasse depois, desfaria o recálculo do automático.
drop trigger if exists exercises_a_classification_guard on public.exercises;
create trigger exercises_a_classification_guard
  before insert or update
  on public.exercises
  for each row execute function public._exercises_classification_guard_trg();

-- ---------------------------------------------------------------------
-- 2. classify_exercise com o padrão de movimento novo
--
-- Padrão de movimento (movementPatternFromName em planValidation.ts — mudar os
-- dois juntos):
--   minúsculas (ASCII + acentuadas do português, por translate: não depende do
--   locale do banco) → sem o que está entre parênteses, números, "°" e "º" →
--   palavras (separadas por espaço) com pelo menos uma letra e que não são de
--   ligação → a primeira, ou as duas primeiras se a primeira é um prefixo
--   genérico (aparelho/verbo/região cujo complemento define o movimento).
--
-- O resto da função é igual a 20261203180000.
-- ---------------------------------------------------------------------
create or replace function public.classify_exercise(
  p_name text,
  p_equipment text,
  p_group_slug text,
  p_modality text,
  out muscle_focus text[],
  out movement_pattern text,
  out needs_gym boolean,
  out finisher_ok boolean,
  out priority smallint)
language plpgsql
immutable
set search_path = public
as $$
declare
  v_name text := coalesce(p_name, '');
  -- Exercícios básicos na ordem de preferência (BASICOS em planValidation.ts).
  v_basicos text[] := array[
    'Agachamento livre (barra)',
    'Leg press 45°',
    'Cadeira extensora',
    'Elevação de quadril (ponte)',
    'Agachamento búlgaro (halteres)',
    'Stiff (halteres)',
    'Mesa flexora',
    'Cadeira abdutora',
    'Afundo (halteres)',
    'Agachamento (halteres)',
    'Cadeira flexora',
    'Agachamento sumô (halter)',
    'Panturrilha em pé (máquina)',
    'Supino reto (halteres)',
    'Supino inclinado (halteres)',
    'Flexão de braço',
    'Supino reto (barra)',
    'Crucifixo reto (halteres)',
    'Puxada frontal (pulley)',
    'Remada baixa (pulley)',
    'Remada curvada (halteres)',
    'Remada unilateral (halter)',
    'Desenvolvimento (halteres)',
    'Elevação lateral (halteres)',
    'Face pull (cabo)',
    'Rosca direta (halteres)',
    'Rosca alternada (halteres)',
    'Rosca martelo (halteres)',
    'Tríceps corda (pulley)',
    'Tríceps testa (halter)',
    'Tríceps francês (halter)',
    'Tríceps coice (halter)',
    'Prancha (frontal)',
    'Abdominal supra',
    'Prancha lateral',
    'Esteira (caminhada)',
    'Bicicleta ergométrica',
    'Elíptico',
    'Caminhada (ao ar livre)',
    'Pular corda'
  ];
  -- PREFIXO_GENERICO em planValidation.ts.
  v_prefixos text[] := array[
    'cadeira', 'mesa', 'elevação', 'elevacao', 'leg', 'pular', 'levantamento',
    'abdominal', 'prancha', 'extensão', 'extensao', 'subida', 'step', 'esteira',
    'bicicleta', 'alongamento', 'mobilidade', 'círculos', 'circulos', 'rotação',
    'rotacao', 'barra', 'hip', 'wall', 'power', 'split', 'dead', 'standing',
    'kettlebell'
  ];
  -- PALAVRA_DE_LIGACAO em planValidation.ts.
  v_ligacao text[] := array[
    'de', 'da', 'do', 'das', 'dos', 'com', 'no', 'na', 'nos', 'nas', 'em', 'e', 'a', 'o'
  ];
  v_rank int;
  v_palavras text[];
  v_sem_academia boolean;
begin
  -- Foco: só vale para o grupo legs (ehFoco em planValidation.ts).
  muscle_focus := '{}';
  if p_group_slug = 'legs' then
    if v_name ~* ('gl[úuÚ]te|ponte|eleva[çcÇ][ãaÃ]o de quadril|abdu|coice|sum[ôoÔ]|stiff'
                  '|b[úuÚ]lgaro|terra|pull through|monster walk|hip thrust') then
      muscle_focus := muscle_focus || 'gluteo'::text;
    end if;
    if v_name ~* ('agachamento|squat|leg press|extensora|extens[ãaÃ]o|afundo|avan[çcÇ]o|hack'
                  '|step-up|passada|pistol')
       and v_name !~* 'sum[ôoÔ]|panturrilha' then
      muscle_focus := muscle_focus || 'quadriceps'::text;
    end if;
    if v_name ~* ('stiff|flexora|flex[ãaÃ]o (mesa|cadeira)|terra|pull through|good morning'
                  '|n[óoÓ]rdic|leg curl') then
      muscle_focus := muscle_focus || 'posterior'::text;
    end if;
  end if;

  -- Padrão de movimento (movementPatternFromName).
  v_palavras := array(
    select t.p
      from unnest(regexp_split_to_array(
             regexp_replace(
               regexp_replace(
                 translate(normalize(v_name, NFC),
                           'ABCDEFGHIJKLMNOPQRSTUVWXYZÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
                           'abcdefghijklmnopqrstuvwxyzáàâãäéèêëíìîïóòôõöúùûüçñ'),
                 '\([^)]*\)?', ' ', 'g'),
               '[0-9°º]', '', 'g'),
             '[ \t\n\r ]+')) with ordinality as t(p, i)
     where t.p ~ '[a-zà-öø-ÿ]'
       and t.p <> all (v_ligacao)
     order by t.i);
  movement_pattern := case
    when cardinality(v_palavras) = 0 then null
    when v_palavras[1] = any (v_prefixos) then array_to_string(v_palavras[1:2], ' ')
    else v_palavras[1]
  end;

  -- Sem academia (isNoGymExercise): ao ar livre / pular corda pelo nome; senão
  -- equipamento de casa E nome sem aparelho.
  v_sem_academia :=
    regexp_replace(v_name, '^\s+|\s+$', '', 'g') ~* '\(ao ar livre\)|^pular corda$'
    or (
      lower(p_equipment) in ('peso corporal', 'halteres', 'halter', 'elástico', 'corda')
      and v_name !~* ('p[êeÊ]ndulo|smith|m[áaÁ]quina|hack|leg press|cadeira|polia|pulley|cabo'
                      '|esteira|ergom|el[íiÍ]ptico|crosstrainer|stair|versaclimber|remo |spinning'
                      '|prowler|barra fixa|paralela|banco')
    );
  needs_gym := not coalesce(v_sem_academia, false);

  -- Finalização: cárdio simples da musculação (CARDIO_INTENSO_RE fora).
  finisher_ok := coalesce(p_group_slug = 'cardio', false)
    and coalesce(p_modality = 'musculacao', false)
    and v_name !~* ('prowler|tabata|hiit|sprint|alta intensidade|versaclimber|patina|trekking'
                    '|nata[çcÇ]|spinning|aero jump');

  -- Prioridade: básico (1..N, na ordem) > incomum (900, nome ou equipamento).
  v_rank := array_position(
    array(select lower(b) from unnest(v_basicos) b), lower(v_name));
  if v_rank is not null then
    priority := v_rank::smallint;
  elsif v_name ~* 'p[êeÊ]ndulo|smith|kettlebell|tren[óÓ]|bola su[íÍ][çÇ]a'
        or coalesce(p_equipment, '') ~* 'p[êeÊ]ndulo|smith|kettlebell|tren[óÓ]|bola su[íÍ][çÇ]a' then
    priority := 900;
  else
    priority := null;
  end if;
end;
$$;

comment on function public.classify_exercise(text, text, text, text) is
  'Classificação automática do exercício pelo nome/equipamento/grupo/modalidade. Porta das regras de planSkeleton.ts e planValidation.ts.';

-- ---------------------------------------------------------------------
-- 3. Recalcula o padrão de movimento de quem está no automático
-- (só toca movement_pattern: não dispara exercises_classify; a trava deixa
-- passar porque a migration roda sem JWT)
-- ---------------------------------------------------------------------
update public.exercises e
   set movement_pattern =
       (select c.movement_pattern
          from public.classify_exercise(e.name, e.equipment, g.slug, e.modality) c)
  from public.exercise_groups g
 where g.id = e.group_id
   and not e.classified_manually;
