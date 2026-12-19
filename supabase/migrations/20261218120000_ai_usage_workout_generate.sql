-- "Gerar novo treino" (spec 2026-12-18-gerar-novo-treino, GN-05): a edge
-- function generate-workout registra cada geração em ai_usage_log com a
-- feature `workout_generate` (cota diária por plano). Idempotente.

alter table public.ai_usage_log drop constraint if exists ai_usage_log_feature_check;
alter table public.ai_usage_log add constraint ai_usage_log_feature_check
  check (feature in (
    'chat', 'sanity_check', 'onboarding_plan', 'coach_plan', 'coach_import_workout',
    'workout_generate',
    'push_inactivity', 'push_streak', 'push_workout', 'push_weekly_summary',
    'push_coach_alert', 'push_plan_update', 'push_goal_achieved', 'push_protein',
    'push_workout_check', 'push_streak_warning', 'push_account_deleted',
    'push_coach_unlinked', 'push_enrollment_accepted', 'push_enrollment_declined',
    'push_student_left_coach'));
