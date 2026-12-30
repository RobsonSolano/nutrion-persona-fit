import { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import { Button, Card, Screen } from '@/components/ui';
import ExercisePickerModal from '@/components/routine/ExercisePickerModal';
import { useExerciseGroups } from '@/hooks/useExercises';
import ImportExerciseMatch from '@/components/coach/ImportExerciseMatch';
import ImportGeneralNotes from '@/components/coach/ImportGeneralNotes';
import ImportUnparsedSegments from '@/components/coach/ImportUnparsedSegments';
import PillPicker from '@/components/coach/PillPicker';
import SerieConjuntaBadge from '@/components/routine/SerieConjuntaBadge';
import { agruparConjuntos } from '@/lib/conjuntos';
import { colors } from '@/lib/theme';
import ImportNewExerciseVisibility, {
  VisibilityChips,
} from '@/components/coach/ImportNewExerciseVisibility';
import {
  addSegmentAsExercise,
  applyGeneralNotes,
  buildSavePayload,
  commonNewVisibility,
  countNewExercises,
  exerciseFlags,
  ignoreSegment,
  keepAsNew,
  newExercisesSummary,
  newLocalExercise,
  newLocalWorkout,
  setAllNewVisibility,
  sourcePagesLabel,
  swapToExisting,
  toLocalWorkouts,
  toSegments,
  unpairExercise,
  type LocalExercise,
  type LocalWorkout,
} from '@/lib/importPreview';
import type { ImportResult, SavedWorkout } from '@/services/workoutImport';
import type { Modality } from '@/types/database';

const GROUP_OPTIONS: { slug: string; label: string }[] = [
  { slug: 'chest', label: 'Peito' },
  { slug: 'back', label: 'Costas' },
  { slug: 'legs', label: 'Pernas' },
  { slug: 'shoulders', label: 'Ombros' },
  { slug: 'biceps', label: 'Bíceps' },
  { slug: 'triceps', label: 'Tríceps' },
  { slug: 'core', label: 'Core' },
  { slug: 'full_body', label: 'Full Body' },
  { slug: 'cardio', label: 'Cardio' },
];

const MODALITY_OPTIONS: { value: Modality; label: string }[] = [
  { value: 'musculacao', label: 'Musculação' },
  { value: 'calistenia', label: 'Calistenia' },
  { value: 'crossfit', label: 'CrossFit' },
  { value: 'corrida', label: 'Corrida' },
  { value: 'generico', label: 'Genérico' },
];

const NO_ADDED_IDS = new Set<string>();

type Props = {
  result: ImportResult;
  destination: 'aluno' | 'template';
  onCancel: () => void;
  onConfirm: (workouts: SavedWorkout[]) => void;
  saving: boolean;
};

export default function ImportWorkoutPreview({
  result,
  destination,
  onCancel,
  onConfirm,
  saving,
}: Props) {
  const [workouts, setWorkouts] = useState<LocalWorkout[]>(() =>
    toLocalWorkouts(result),
  );
  const [segments, setSegments] = useState(() => toSegments(result));
  const [copyNotes, setCopyNotes] = useState(false);
  const generalNotes = result.general_notes?.trim() || null;

  const totalNew = useMemo(() => countNewExercises(workouts), [workouts]);
  const newSummary = useMemo(() => newExercisesSummary(workouts), [workouts]);

  /** Exercício do último "Trocar". Continua depois de fechar, para o picker
   *  não mudar de modalidade/grupo (e consultar o banco) já fechado. */
  const [swapTarget, setSwapTarget] = useState<{
    workoutId: string;
    exId: string;
  } | null>(null);
  const [swapOpen, setSwapOpen] = useState(false);
  const groupsQ = useExerciseGroups();
  const swapWorkout = workouts.find((w) => w.id === swapTarget?.workoutId);
  const swapExercise = swapWorkout?.exercises.find(
    (e) => e.id === swapTarget?.exId,
  );
  const swapGroupId =
    groupsQ.data?.find((g) => g.slug === swapExercise?.group_slug)?.id ?? null;

  /** Marcado no atalho só quando todos os novos têm a mesma escolha. */
  const allNewVisibility = useMemo(() => commonNewVisibility(workouts), [workouts]);

  function updateWorkout(id: string, patch: Partial<LocalWorkout>) {
    setWorkouts((prev) =>
      prev.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    );
  }

  function updateExercise(
    workoutId: string,
    exId: string,
    patch: Partial<LocalExercise>,
  ) {
    setWorkouts((prev) =>
      prev.map((w) =>
        w.id !== workoutId
          ? w
          : {
              ...w,
              exercises: w.exercises.map((e) =>
                e.id === exId ? { ...e, ...patch } : e,
              ),
            },
      ),
    );
  }

  function removeWorkout(id: string) {
    setWorkouts((prev) => prev.filter((w) => w.id !== id));
  }

  function removeExercise(workoutId: string, exId: string) {
    setWorkouts((prev) =>
      prev.map((w) =>
        w.id !== workoutId
          ? w
          : { ...w, exercises: w.exercises.filter((e) => e.id !== exId) },
      ),
    );
  }

  function addExercise(workoutId: string) {
    const newId = `e-${Date.now()}`;
    const w = workouts.find((x) => x.id === workoutId);
    setWorkouts((prev) =>
      prev.map((wk) =>
        wk.id !== workoutId
          ? wk
          : {
              ...wk,
              exercises: [
                ...wk.exercises,
                newLocalExercise(newId, w?.group_slug ?? 'full_body'),
              ],
            },
      ),
    );
  }

  function addWorkout() {
    const added = newLocalWorkout(
      `w-${Date.now()}`,
      workouts.length,
      copyNotes ? generalNotes : null,
    );
    setWorkouts((prev) => [...prev, added]);
  }

  function toggleCopyNotes(copy: boolean) {
    setCopyNotes(copy);
    setWorkouts((prev) => applyGeneralNotes(prev, generalNotes, copy));
  }

  function addFromSegment(index: number, workoutId?: string) {
    const segment = segments[index];
    if (!segment) return;
    const exerciseId = `e-trecho-${Date.now()}`;
    setWorkouts((prev) =>
      addSegmentAsExercise(prev, segment, {
        exerciseId,
        workoutId,
        // Treino criado agora segue a escolha das observações gerais.
        newWorkoutDescription: copyNotes ? generalNotes : null,
      }),
    );
    setSegments((prev) => ignoreSegment(prev, index));
  }

  function handleConfirm() {
    onConfirm(buildSavePayload(workouts));
  }

  const canConfirm =
    workouts.length > 0 &&
    workouts.some((w) =>
      w.exercises.some((e) => e.name.trim().length > 0),
    );

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <View className="flex-row items-center gap-3 px-5 py-3 border-b border-border-subtle">
        <Pressable
          onPress={onCancel}
          hitSlop={12}
          className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
          disabled={saving}
        >
          <ArrowLeft size={18} color={colors.textDim} />
        </Pressable>
        <View className="flex-1">
          <Text className="text-text font-semibold text-base">
            Revisar treino
          </Text>
          {newSummary && (
            <Text
              testID="import-resumo-novos"
              className="text-violet-soft text-[11px] mt-0.5"
            >
              {newSummary}
            </Text>
          )}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: 60,
          gap: 14,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View className="flex-row items-start gap-2 rounded-2xl border border-violet/30 bg-violet/5 px-3 py-2.5">
          <Sparkles size={14} color={colors.violetSoft} />
          <Text className="text-text-dim text-[12px] flex-1 leading-relaxed">
            Edite o que precisar. Exercícios novos são criados com o grupo
            muscular que a IA inferiu.
          </Text>
        </View>

        {generalNotes && (
          <ImportGeneralNotes
            notes={generalNotes}
            copy={copyNotes}
            onChangeCopy={toggleCopyNotes}
            disabled={saving}
          />
        )}

        {segments.length > 0 && (
          <ImportUnparsedSegments
            segments={segments}
            workouts={workouts}
            onAdd={addFromSegment}
            onIgnore={(i) => setSegments((prev) => ignoreSegment(prev, i))}
            disabled={saving}
          />
        )}

        {workouts.length === 0 && (
          <Text testID="import-previa-vazia" className="text-text-muted text-xs text-center py-2">
            Nenhum treino montado. Adicione os trechos como exercício ou crie um treino.
          </Text>
        )}

        {totalNew >= 2 && (
          <View
            testID="import-marcar-todos"
            className="flex-row items-center flex-wrap gap-2"
          >
            <Text className="text-text-dim text-[12px]">
              Marcar todos os novos como…
            </Text>
            <VisibilityChips
              value={allNewVisibility}
              onChange={(v) =>
                setWorkouts((prev) => setAllNewVisibility(prev, v))
              }
              disabled={saving}
              testIDPrefix="import-marcar-todos"
            />
          </View>
        )}

        {workouts.map((w, wi) => (
          <WorkoutBlock
            key={w.id}
            workout={w}
            index={wi}
            onUpdate={(patch) => updateWorkout(w.id, patch)}
            onRemove={() => removeWorkout(w.id)}
            onUpdateExercise={(exId, patch) =>
              updateExercise(w.id, exId, patch)
            }
            onRemoveExercise={(exId) => removeExercise(w.id, exId)}
            onAddExercise={() => addExercise(w.id)}
            onUnpair={(pairKey) =>
              setWorkouts((prev) => unpairExercise(prev, pairKey))
            }
            onOpenPicker={(exId) => {
              setSwapTarget({ workoutId: w.id, exId });
              setSwapOpen(true);
            }}
            disabled={saving}
          />
        ))}

        <Button
          label="+ Adicionar outro treino"
          onPress={addWorkout}
          variant="ghost"
          disabled={saving}
        />

        <Button
          label={
            destination === 'aluno'
              ? 'Finalizar e criar treino do aluno'
              : 'Finalizar e salvar na biblioteca'
          }
          onPress={handleConfirm}
          variant="primary"
          loading={saving}
          disabled={!canConfirm || saving}
          icon={<Check size={18} color={colors.textInverse} />}
        />
      </ScrollView>

      {/* Só monta no primeiro "Trocar": o picker carrega o catálogo. */}
      {swapTarget && (
        <ExercisePickerModal
          visible={swapOpen && !!swapExercise}
          onClose={() => setSwapOpen(false)}
          modality={swapWorkout?.modality ?? 'musculacao'}
          preferredGroupId={swapGroupId}
          addedExerciseIds={NO_ADDED_IDS}
          onSelect={(picked) => {
            if (swapWorkout && swapExercise) {
              updateExercise(
                swapWorkout.id,
                swapExercise.id,
                swapToExisting(swapExercise, picked),
              );
            }
            setSwapOpen(false);
          }}
        />
      )}
    </Screen>
  );
}

function WorkoutBlock({
  workout,
  index,
  onUpdate,
  onRemove,
  onUpdateExercise,
  onRemoveExercise,
  onAddExercise,
  onOpenPicker,
  onUnpair,
  disabled,
}: {
  workout: LocalWorkout;
  index: number;
  onUpdate: (patch: Partial<LocalWorkout>) => void;
  onRemove: () => void;
  onUpdateExercise: (exId: string, patch: Partial<LocalExercise>) => void;
  onRemoveExercise: (exId: string) => void;
  onAddExercise: () => void;
  onOpenPicker: (exId: string) => void;
  onUnpair: (pairKey: string) => void;
  disabled: boolean;
}) {
  const cards = agruparConjuntos(workout.exercises);
  const pageLabel = sourcePagesLabel(workout.source_pages);
  const renderExercise = (ex: LocalExercise) => (
    <ExerciseBlock
      key={ex.id}
      exercise={ex}
      number={workout.exercises.indexOf(ex) + 1}
      onUpdate={(patch) => onUpdateExercise(ex.id, patch)}
      onRemove={() => onRemoveExercise(ex.id)}
      onOpenPicker={() => onOpenPicker(ex.id)}
      disabled={disabled}
    />
  );

  return (
    <Card padding="md" glow accent="violet">
      <View className="flex-row items-center gap-2 mb-3">
        <View className="h-7 w-7 rounded-xl bg-violet/15 border border-violet/40 items-center justify-center">
          <Text className="text-violet-soft text-xs font-bold">
            {index + 1}
          </Text>
        </View>
        <TextInput
          value={workout.name}
          onChangeText={(v) => onUpdate({ name: v })}
          placeholder="Nome do treino"
          placeholderTextColor={colors.textMuted}
          style={{
            flex: 1,
            color: colors.text,
            fontSize: 16,
            fontWeight: '700',
            paddingVertical: 4,
          }}
          editable={!disabled}
        />
        <Pressable
          onPress={onRemove}
          hitSlop={8}
          className="h-9 w-9 rounded-2xl bg-surface-muted border border-border items-center justify-center active:opacity-70"
          disabled={disabled}
        >
          <Trash2 size={14} color={colors.danger} />
        </Pressable>
      </View>

      {pageLabel && (
        <Text testID="import-treino-pagina" className="text-text-muted text-[11px] ml-9 -mt-2 mb-3">
          {pageLabel}
        </Text>
      )}

      <Text className="text-text-dim text-[11px] uppercase tracking-widest mb-2">
        Descrição
      </Text>
      <View className="rounded-xl border border-border bg-surface mb-3">
        <TextInput
          testID={`import-descricao-${index}`}
          value={workout.description ?? ''}
          onChangeText={(v) => onUpdate({ description: v })}
          placeholder="Observações do treino (opcional)"
          placeholderTextColor={colors.textMuted}
          multiline
          textAlignVertical="top"
          style={{ color: colors.text, fontSize: 13, padding: 10, minHeight: 40 }}
          editable={!disabled}
        />
      </View>

      <Text className="text-text-dim text-[11px] uppercase tracking-widest mb-2">
        Modalidade
      </Text>
      <PillPicker
        options={MODALITY_OPTIONS.map((o) => ({
          value: o.value,
          label: o.label,
        }))}
        value={workout.modality}
        onChange={(v) => onUpdate({ modality: v as Modality })}
        disabled={disabled}
      />

      <View className="h-px bg-border-subtle my-3" />

      {workout.exercises.length === 0 && (
        <Text className="text-text-muted text-xs py-2 text-center">
          Sem exercícios. Toque em [+ Adicionar exercício] abaixo.
        </Text>
      )}

      <View className="gap-2">
        {cards.map(({ principal, conjunto }) => {
          const pairKey = principal.pair_key;
          if (!conjunto || !pairKey) return renderExercise(principal);
          return (
            <View
              key={pairKey}
              className="rounded-2xl border border-accent/30 p-1.5 gap-1.5"
            >
              <View className="flex-row items-center justify-between px-1">
                <SerieConjuntaBadge />
                <Pressable
                  testID="import-desfazer-par"
                  onPress={() => onUnpair(pairKey)}
                  hitSlop={8}
                  disabled={disabled}
                  className="active:opacity-70"
                >
                  <Text className="text-text-dim text-[11px] font-semibold">
                    Desfazer par
                  </Text>
                </Pressable>
              </View>
              {renderExercise(principal)}
              {renderExercise(conjunto)}
            </View>
          );
        })}
      </View>

      <Pressable
        onPress={onAddExercise}
        className="mt-3 rounded-2xl border border-dashed border-border-strong bg-surface-muted px-3 py-2.5 flex-row items-center justify-center gap-2 active:opacity-70"
        disabled={disabled}
      >
        <Plus size={14} color={colors.accent} />
        <Text className="text-accent text-sm font-semibold">
          Adicionar exercício
        </Text>
      </Pressable>
    </Card>
  );
}

function ExerciseBlock({
  exercise,
  number,
  onUpdate,
  onRemove,
  onOpenPicker,
  disabled,
}: {
  exercise: LocalExercise;
  number: number;
  onUpdate: (patch: Partial<LocalExercise>) => void;
  onRemove: () => void;
  onOpenPicker: () => void;
  disabled: boolean;
}) {
  const [showGroupPicker, setShowGroupPicker] = useState(false);
  const isNew = !exercise.matched_exercise_id;
  const groupLabel =
    GROUP_OPTIONS.find((g) => g.slug === exercise.group_slug)?.label ??
    'Grupo';

  const { revise } = exerciseFlags(exercise);

  return (
    <View
      className={`rounded-2xl border bg-surface-muted px-3 py-2.5 ${
        revise ? 'border-warn' : 'border-border'
      }`}
    >
      <View className="flex-row items-start gap-2">
        <Text className="text-text-muted text-xs font-semibold mt-2">
          {number}.
        </Text>
        <View className="flex-1">
          {revise && (
            <Text
              testID="import-selo-revise"
              className="text-warn text-[10px] font-bold uppercase tracking-widest"
            >
              Revise
            </Text>
          )}
          <TextInput
            value={exercise.name}
            onChangeText={(v) => onUpdate({ name: v })}
            placeholder="Nome do exercício"
            placeholderTextColor={colors.textMuted}
            style={{
              color: colors.text,
              fontSize: 14,
              fontWeight: '600',
              paddingVertical: 2,
            }}
            editable={!disabled}
          />
          <View className="flex-row items-center flex-wrap gap-1.5 mt-1">
            {isNew ? (
              <Pressable
                onPress={() => setShowGroupPicker((v) => !v)}
                hitSlop={6}
                className="flex-row items-center gap-1 rounded-full border border-violet/40 bg-violet/10 px-2 py-0.5 active:opacity-70"
                disabled={disabled}
              >
                <Text className="text-violet-soft text-[10px] font-bold uppercase tracking-widest">
                  novo · {groupLabel}
                </Text>
                <ChevronDown size={10} color={colors.violetSoft} />
              </Pressable>
            ) : (
              <View className="flex-row items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5">
                <Check size={10} color={colors.accent} />
                <Text className="text-accent text-[10px] font-bold uppercase tracking-widest">
                  na base
                </Text>
              </View>
            )}
          </View>

          <ImportExerciseMatch
            exercise={exercise}
            onSwap={(target) => onUpdate(swapToExisting(exercise, target))}
            onOpenPicker={onOpenPicker}
            onKeepNew={() => onUpdate(keepAsNew(exercise))}
            disabled={disabled}
          />

          {showGroupPicker && (
            <View className="mt-2">
              <PillPicker
                options={GROUP_OPTIONS.map((g) => ({
                  value: g.slug,
                  label: g.label,
                }))}
                value={exercise.group_slug}
                onChange={(v) => {
                  onUpdate({ group_slug: v });
                  setShowGroupPicker(false);
                }}
                disabled={disabled}
              />
            </View>
          )}

          {isNew && (
            <ImportNewExerciseVisibility
              value={exercise.visibility}
              onChange={(visibility) => onUpdate({ visibility })}
              disabled={disabled}
            />
          )}

          <View className="flex-row gap-2 mt-2">
            <NumField
              label="Séries"
              value={exercise.sets}
              onChange={(n) => onUpdate({ sets: n })}
              disabled={disabled}
            />
            <NumField
              label="Reps mín"
              value={exercise.reps_min}
              onChange={(n) => onUpdate({ reps_min: n })}
              disabled={disabled}
            />
            <NumField
              label="Reps máx"
              value={exercise.reps_max}
              onChange={(n) => onUpdate({ reps_max: n })}
              disabled={disabled}
            />
          </View>

          {(exercise.notes != null || exercise.notes === '') && (
            <View className="mt-2 rounded-xl border border-border bg-surface">
              <TextInput
                value={exercise.notes ?? ''}
                onChangeText={(v) => onUpdate({ notes: v || null })}
                placeholder="Notas (variação, pausa, etc)"
                placeholderTextColor={colors.textMuted}
                multiline
                style={{
                  color: colors.text,
                  fontSize: 13,
                  padding: 10,
                  minHeight: 36,
                }}
                editable={!disabled}
              />
            </View>
          )}
          {exercise.notes == null && (
            <Pressable
              onPress={() => onUpdate({ notes: '' })}
              hitSlop={6}
              disabled={disabled}
              className="mt-2 active:opacity-70"
            >
              <Text className="text-text-muted text-[11px]">
                + adicionar notas
              </Text>
            </Pressable>
          )}
        </View>

        <Pressable
          onPress={onRemove}
          hitSlop={8}
          className="h-8 w-8 rounded-xl bg-surface border border-border items-center justify-center active:opacity-70"
          disabled={disabled}
        >
          <Trash2 size={13} color={colors.danger} />
        </Pressable>
      </View>
    </View>
  );
}

function NumField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: number | null;
  onChange: (n: number | null) => void;
  disabled?: boolean;
}) {
  return (
    <View className="flex-1">
      <Text className="text-text-muted text-[10px] uppercase tracking-widest mb-1">
        {label}
      </Text>
      <View className="rounded-xl border border-border bg-surface">
        <TextInput
          value={value != null ? String(value) : ''}
          onChangeText={(v) => {
            const digits = v.replace(/\D/g, '').slice(0, 3);
            onChange(digits.length > 0 ? Number(digits) : null);
          }}
          placeholder="-"
          placeholderTextColor={colors.textMuted}
          keyboardType="number-pad"
          style={{
            color: colors.text,
            fontSize: 14,
            paddingVertical: 8,
            paddingHorizontal: 10,
            textAlign: 'center',
          }}
          editable={!disabled}
        />
      </View>
    </View>
  );
}
