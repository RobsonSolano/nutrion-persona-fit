import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import {
  ArrowLeft,
  Camera,
  FileText,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Trash2,
  AlertTriangle,
} from 'lucide-react-native';
import { Button, Card, Screen } from '@/components/ui';
import ConfirmModal from '@/components/ui/ConfirmModal';
import PaywallNotice from '@/components/ui/PaywallNotice';
import { useAlert } from '@/components/GlobalAlertProvider';
import { colors } from '@/lib/theme';
import { readFileAsBase64 } from '@/lib/uploadFile';
import { handleNeedsUpgrade, openPaywall } from '@/lib/paywall';
import { useAiCoachLocked } from '@/hooks/useEntitlement';
import { useDailyCoachImportUsage } from '@/hooks/useAiUsage';
import { coachImportLimitAlert, DailyLimitError } from '@/lib/dailyLimit';
import {
  useImportWorkoutAi,
  useSaveImportedWorkout,
} from '@/hooks/useWorkoutImport';
import {
  isNeedsPageImages,
  type ImportImage,
  type ImportResult,
  type NeedsPageImages,
  type SavedWorkout,
} from '@/services/workoutImport';
import ImportWorkoutPreview from '@/components/coach/ImportWorkoutPreview';
import { hasPreviewContent, savedImportMessage } from '@/lib/importPreview';
import {
  FIRST_WORKOUTS,
  FIRST_WORKOUTS_LABEL,
  FichaMuitoGrandeError,
  fichaMuitoGrandeAlert,
  SEND_SEPARATELY_ALERT,
  SEND_SEPARATELY_LABEL,
  SEND_SEPARATELY_PDF_ALERT,
} from '@/lib/importTooLarge';
import {
  checkPdfLimits,
  firstPagesToRender,
  formatPdfSize,
  keepPdfSourcePages,
  noWorkoutsMessage,
  pdfErrorAlert,
  pdfLimitAlert,
  PdfImportError,
  pdfTooLargeAlert,
  PDF_MAX_BYTES,
  PDF_MAX_MB,
  PDF_MAX_PAGES,
  PDF_OPEN_ERROR_ALERT,
  PDF_PROTECTED_ALERT,
  PDF_SCANNED_ALERT,
} from '@/lib/pdfImport';
import {
  deleteCacheFiles,
  getPdfPageCount,
  pdfImportAvailable,
  pdfRenderAvailable,
  pickPdf,
  renderPdfPages,
  type PickedPdf,
} from '@/lib/pdfNative';

const MAX_IMAGES = 3;
const TARGET_WIDTH = 1280;

type Phase = 'setup' | 'extracting' | 'preview' | 'saving';

/** Etapa do PDF escaneado; null = envio comum. */
type ScanStep = 'convertendo' | 'lendo' | null;

type LocalImage = {
  uri: string;
  base64: string;
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
};

/** Só o caminho no cache: o base64 é lido na hora do envio e não fica em estado. */
type LocalPdf = PickedPdf & { pages: number | null };

export default function ImportWorkoutScreen() {
  const router = useRouter();
  const alert = useAlert();
  const params = useLocalSearchParams<{
    destination?: string;
    student_id?: string;
  }>();
  const destination =
    params.destination === 'aluno' ? 'aluno' : 'template';
  const studentId = params.student_id;

  const importMutation = useImportWorkoutAi();
  const saveMutation = useSaveImportedWorkout();
  const aiCoachLocked = useAiCoachLocked();
  const importUsage = useDailyCoachImportUsage(!aiCoachLocked);

  const [phase, setPhase] = useState<Phase>('setup');
  const [images, setImages] = useState<LocalImage[]>([]);
  const [text, setText] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [scanStep, setScanStep] = useState<ScanStep>(null);
  /** Aviso "Ficha muito grande" aberto. */
  const [tooLarge, setTooLarge] = useState<{
    title: string;
    message: string;
    canFirst: boolean;
    isPdf: boolean;
    /** Fechar sem importar os primeiros remove o PDF anexado. */
    discardPdf: boolean;
  } | null>(null);
  const [pdf, setPdf] = useState<LocalPdf | null>(null);
  const pdfRef = useRef<LocalPdf | null>(null);
  const pickingPdf = useRef(false);
  const mounted = useRef(true);
  /** JPEGs das páginas gerados no cache, ainda não apagados. */
  const pageFiles = useRef<string[]>([]);
  const pdfAvailable = pdfImportAvailable();

  // O cache do PDF não sobrevive à tela (CA-26).
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (pdfRef.current) void deleteCacheFiles([pdfRef.current.uri]);
      void deleteCacheFiles(pageFiles.current);
    };
  }, []);

  /** Troca ou remove o PDF anexado, apagando o arquivo anterior do cache. */
  function replacePdf(next: LocalPdf | null) {
    const prev = pdfRef.current;
    if (prev && prev.uri !== next?.uri) void deleteCacheFiles([prev.uri]);
    pdfRef.current = next;
    setPdf(next);
  }

  async function handlePickPdf() {
    if (pickingPdf.current) return;
    pickingPdf.current = true;
    try {
      const picked = await pickPdf();
      if (!picked) return;
      const count = await getPdfPageCount(picked.uri);
      if (!mounted.current) {
        void deleteCacheFiles([picked.uri]);
        return;
      }
      if (count === 'protegido') {
        void deleteCacheFiles([picked.uri]);
        alert.showAlert(PDF_PROTECTED_ALERT);
        return;
      }
      const next: LocalPdf = { ...picked, pages: count };
      const check = checkPdfLimits(next);
      if (!check.ok) {
        const content = pdfLimitAlert(check.reason, next, {
          canRender: pdfRenderAvailable(),
        });
        // Só fica anexado se der para importar os primeiros treinos.
        if (content.canFirst) replacePdf(next);
        else void deleteCacheFiles([next.uri]);
        setTooLarge({ ...content, isPdf: true, discardPdf: content.canFirst });
        return;
      }
      replacePdf(next);
    } catch {
      alert.showAlert(PDF_OPEN_ERROR_ALERT);
    } finally {
      pickingPdf.current = false;
    }
  }

  function closeTooLarge() {
    if (tooLarge?.discardPdf) replacePdf(null);
    setTooLarge(null);
  }

  async function pickImage(source: 'camera' | 'library') {
    if (images.length >= MAX_IMAGES) {
      Alert.alert(
        'Limite atingido',
        `Máximo de ${MAX_IMAGES} imagens por importação.`,
      );
      return;
    }
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Permissão necessária',
        `Precisamos de acesso à ${source === 'camera' ? 'câmera' : 'galeria'}.`,
      );
      return;
    }
    const launcher =
      source === 'camera'
        ? ImagePicker.launchCameraAsync
        : ImagePicker.launchImageLibraryAsync;
    try {
      const picked = await launcher({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
        exif: false,
        allowsEditing: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const resized = await manipulateAsync(
        asset.uri,
        asset.width > TARGET_WIDTH ? [{ resize: { width: TARGET_WIDTH } }] : [],
        { compress: 0.8, format: SaveFormat.JPEG },
      );
      const base64 = await readFileAsBase64(resized.uri);
      setImages((prev) => [
        ...prev,
        { uri: resized.uri, base64, mime: 'image/jpeg' },
      ]);
    } catch (err) {
      alert.showError(err);
    }
  }

  function removeImage(idx: number) {
    setImages((prev) => prev.filter((_, i) => i !== idx));
  }

  function showImportLimit(limit: number, tier: string | null) {
    const options = coachImportLimitAlert(limit, tier);
    alert.showAlert({
      ...options,
      onConfirm:
        'confirmLabel' in options
          ? () => openPaywall('coach_import_workout')
          : undefined,
    });
  }

  /** Converte as páginas em imagem. null = falhou (já avisou) ou a tela saiu. */
  async function renderPages(uri: string, pages: number[]) {
    setScanStep('convertendo');
    try {
      const rendered = await renderPdfPages(uri, pages);
      pageFiles.current = rendered.map((p) => p.uri);
      // Saiu da tela no meio da conversão: não envia (o `finally` apaga).
      return mounted.current ? rendered : null;
    } catch (err) {
      // Mensagem fixa: o erro nativo não vai para a tela.
      if (mounted.current) {
        const protegido = (err as { code?: unknown } | null)?.code === 'ERR_PDF_PASSWORD';
        alert.showAlert(protegido ? PDF_PROTECTED_ALERT : PDF_OPEN_ERROR_ALERT);
      }
      return null;
    }
  }

  async function handleGenerate(requested?: number) {
    if (aiCoachLocked) {
      openPaywall('coach_import_workout');
      return;
    }
    const sendingPdf = pdfRef.current;
    if (!sendingPdf && images.length === 0 && text.trim().length === 0) {
      Alert.alert(
        'Falta conteúdo',
        'Envie pelo menos uma imagem ou descreva o treino.',
      );
      return;
    }
    // Cota já esgotada: avisa sem chamar a edge. Limite 0 fica com o 402 do servidor.
    if (importUsage.limit > 0 && importUsage.limitReached) {
      showImportLimit(importUsage.limit, importUsage.tier);
      return;
    }
    // PDF acima de 10 MB não sobe inteiro: só os primeiros treinos, em imagem.
    const oversized = !!sendingPdf && sendingPdf.size > PDF_MAX_BYTES;
    const maxWorkouts = oversized ? FIRST_WORKOUTS : requested;
    setScanStep(null);
    setPhase('extracting');
    // O PDF só fica anexado se ainda der para reenviar com os primeiros treinos.
    let keepPdf = false;
    try {
      const common = {
        text: text.trim(),
        destination,
        studentId,
        maxWorkouts,
      } as const;
      /** Envia as páginas do PDF como imagem. null = não deu (já tratado). */
      const sendPages = async (
        uri: string,
        pages: number[],
        pdfPagesText: { page: number; text: string }[],
        pdfTotalPages: number,
      ) => {
        const rendered = await renderPages(uri, pages);
        if (!rendered) return null;
        setScanStep('lendo');
        return importMutation.mutateAsync({
          ...common,
          images: [],
          pageImages: rendered.map((p) => ({
            base64: p.base64,
            mime: 'image/jpeg' as const,
            page: p.page,
          })),
          pdfPagesText,
          pdfTotalPages,
        });
      };

      let data: ImportResult | NeedsPageImages | null;
      if (sendingPdf && oversized) {
        const total = sendingPdf.pages;
        if (total === null) {
          setPhase('setup');
          alert.showAlert(PDF_OPEN_ERROR_ALERT);
          return;
        }
        data = await sendPages(sendingPdf.uri, firstPagesToRender(total), [], total);
      } else {
        let pdfPayload: { base64: string; name: string } | undefined;
        if (sendingPdf) {
          try {
            pdfPayload = {
              base64: await readFileAsBase64(sendingPdf.uri),
              name: sendingPdf.name,
            };
          } catch {
            setPhase('setup');
            alert.showAlert(PDF_OPEN_ERROR_ALERT);
            return;
          }
        }
        const apiImages: ImportImage[] = images.map((i) => ({
          base64: i.base64,
          mime: i.mime,
        }));
        data = await importMutation.mutateAsync({
          ...common,
          images: apiImages,
          pdf: pdfPayload,
        });
        if (sendingPdf && isNeedsPageImages(data)) {
          if (!pdfRenderAvailable()) {
            setPhase('setup');
            alert.showAlert(PDF_SCANNED_ALERT);
            return;
          }
          data = await sendPages(
            sendingPdf.uri,
            data.needs_page_images,
            data.pdf_pages_text,
            data.pdf_total_pages,
          );
        }
      }
      // O 2º envio nunca pede páginas de novo.
      if (!data || isNeedsPageImages(data)) {
        setPhase('setup');
        return;
      }
      // Sem treino mas com trechos crus, a prévia abre vazia.
      if (!hasPreviewContent(data)) {
        setPhase('setup');
        alert.showAlert({
          title: 'Não consegui extrair',
          message: noWorkoutsMessage(pdfAvailable),
          type: 'warning',
        });
        return;
      }
      setResult(keepPdfSourcePages(data, !!sendingPdf));
      setPhase('preview');
    } catch (err) {
      setPhase('setup');
      // Gating do billing-core: 402 needs_upgrade → paywall.
      if (handleNeedsUpgrade(err)) return;
      // Cota diária do plano: 429 daily_limit.
      if (err instanceof DailyLimitError) {
        void importUsage.refetch();
        showImportLimit(err.limit ?? importUsage.limit, err.tier);
        return;
      }
      if (err instanceof FichaMuitoGrandeError) {
        const firstTried = maxWorkouts !== undefined;
        const content = sendingPdf
          ? pdfTooLargeAlert(err, {
              firstTried,
              pdf: sendingPdf,
              canRender: pdfRenderAvailable(),
            })
          : fichaMuitoGrandeAlert(err, firstTried);
        keepPdf = content.canFirst;
        setTooLarge({ ...content, isPdf: !!sendingPdf, discardPdf: !!sendingPdf });
        return;
      }
      if (err instanceof PdfImportError) {
        alert.showAlert(pdfErrorAlert(err.kind));
        return;
      }
      alert.showError(err);
    } finally {
      // Terminou (sucesso ou erro): apaga os arquivos do cache e solta o base64
      // guardado pela mutação.
      if (pageFiles.current.length > 0) {
        void deleteCacheFiles(pageFiles.current);
        pageFiles.current = [];
      }
      if (sendingPdf) {
        importMutation.reset();
        if (!keepPdf) replacePdf(null);
      }
    }
  }

  async function handleSave(workouts: SavedWorkout[]) {
    setPhase('saving');
    try {
      const saved = await saveMutation.mutateAsync({
        destination,
        studentId,
        workouts,
      });
      const created =
        destination === 'aluno'
          ? saved.created_routine_ids.length
          : saved.created_template_ids.length;
      alert.showAlert({
        title: 'Treino importado',
        message: savedImportMessage(created, saved),
        type: 'success',
      });
      router.back();
    } catch (err) {
      setPhase('preview');
      alert.showError(err);
    }
  }

  if (phase === 'extracting') {
    return (
      <FullScreen
        title={
          scanStep === 'convertendo'
            ? 'Convertendo as páginas escaneadas…'
            : scanStep === 'lendo'
            ? 'Lendo as páginas com IA… pode levar até 2 minutos.'
            : pdf
            ? 'Lendo o PDF com IA…'
            : images.length > 1
            ? 'Lendo as imagens com IA… com várias fotos pode levar até 2 minutos.'
            : 'Lendo o material com IA…'
        }
      />
    );
  }
  if (phase === 'saving') {
    return <FullScreen title="Salvando treino…" />;
  }
  if (phase === 'preview' && result) {
    return (
      <ImportWorkoutPreview
        result={result}
        destination={destination}
        onCancel={() => setPhase('setup')}
        onConfirm={handleSave}
        saving={saveMutation.isPending}
      />
    );
  }

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <View className="flex-row items-center gap-3 px-5 py-3 border-b border-border-subtle">
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
        >
          <ArrowLeft size={18} color={colors.textDim} />
        </Pressable>
        <Text className="text-text font-semibold text-base flex-1">
          Importar treino via IA
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: 60,
          gap: 14,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Card padding="md">
          <View className="flex-row items-start gap-3">
            <View className="h-9 w-9 rounded-2xl bg-warn/10 border border-warn/40 items-center justify-center mt-0.5">
              <AlertTriangle size={16} color={colors.warn} />
            </View>
            <View className="flex-1">
              <Text className="text-text text-sm font-semibold">
                Quanto mais nítido, melhor
              </Text>
              <Text className="text-text-dim text-[12px] mt-1 leading-relaxed">
                Tire as fotos com boa luz, papel plano e caligrafia legível. Se
                a IA errar, você revisa tudo antes de salvar.
              </Text>
            </View>
          </View>
        </Card>

        {!pdf && (
          <Card padding="md">
            <Text className="text-text-dim text-[11px] uppercase tracking-widest mb-3">
              Imagens (até {MAX_IMAGES})
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {images.map((img, i) => (
                <View
                  key={img.uri}
                  className="rounded-2xl overflow-hidden border border-border bg-surface-muted"
                  style={{ width: 92, height: 92 }}
                >
                  <Image
                    source={{ uri: img.uri }}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="cover"
                  />
                  <Pressable
                    onPress={() => removeImage(i)}
                    hitSlop={6}
                    className="absolute top-1 right-1 h-7 w-7 rounded-full bg-bg-deep/80 items-center justify-center border border-border"
                  >
                    <Trash2 size={12} color={colors.danger} />
                  </Pressable>
                </View>
              ))}
              {images.length < MAX_IMAGES && (
                <View className="flex-row gap-2">
                  <AddTile
                    icon={<Camera size={16} color={colors.accent} />}
                    label="Câmera"
                    onPress={() => pickImage('camera')}
                  />
                  <AddTile
                    icon={<ImageIcon size={16} color={colors.accent} />}
                    label="Galeria"
                    onPress={() => pickImage('library')}
                  />
                </View>
              )}
            </View>
          </Card>
        )}

        {pdf && (
          <Card padding="md">
            <Text
              testID="import-pdf-aviso"
              className="text-text-dim text-[11px] uppercase tracking-widest mb-3"
            >
              PDF (até {PDF_MAX_MB} MB e {PDF_MAX_PAGES} páginas)
            </Text>
            <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface-muted p-3">
              <FileText size={20} color={colors.accent} />
              <View className="flex-1">
                <Text
                  testID="import-pdf-nome"
                  className="text-text text-sm font-semibold"
                  numberOfLines={2}
                >
                  {pdf.name}
                </Text>
                <View className="flex-row mt-0.5">
                  <Text testID="import-pdf-tamanho" className="text-text-dim text-[12px]">
                    {formatPdfSize(pdf.size)}
                  </Text>
                  {pdf.pages !== null && (
                    <Text testID="import-pdf-paginas" className="text-text-dim text-[12px]">
                      {` · ${pdf.pages} ${pdf.pages === 1 ? 'página' : 'páginas'}`}
                    </Text>
                  )}
                </View>
              </View>
              <Pressable
                testID="import-pdf-remover"
                accessibilityRole="button"
                accessibilityLabel="Remover PDF"
                onPress={() => replacePdf(null)}
                hitSlop={8}
                className="h-9 w-9 rounded-full bg-bg-deep/80 items-center justify-center border border-border active:opacity-70"
              >
                <Trash2 size={14} color={colors.danger} />
              </Pressable>
            </View>
          </Card>
        )}

        {pdfAvailable && images.length === 0 && (
          <Button
            testID="import-pdf"
            label="Importar PDF"
            onPress={handlePickPdf}
            variant="secondary"
            icon={<FileText size={16} color={colors.accent} />}
          />
        )}

        <Card padding="md">
          <Text className="text-text-dim text-[11px] uppercase tracking-widest mb-3">
            Descrever treino (opcional)
          </Text>
          <View className="rounded-2xl border border-border bg-surface">
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Cole a ficha ou descreva os treinos (A1, A2, A3… B1, B2…). Quanto mais detalhe, melhor."
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
              style={{
                minHeight: 140,
                maxHeight: 320,
                color: colors.text,
                padding: 14,
                fontSize: 15,
                lineHeight: 22,
              }}
            />
          </View>
          <Text className="text-text-muted text-[11px] mt-2">
            {text.length} caracteres
          </Text>
        </Card>

        {aiCoachLocked && (
          <PaywallNotice
            feature="coach_import_workout"
            title="Importar treino por IA é Pro"
            description="Extraia treinos de fotos e textos automaticamente. Assine pra desbloquear. Toque pra ver os planos."
          />
        )}

        {!aiCoachLocked && importUsage.limit > 0 && importUsage.data !== undefined && (
          <Text
            testID="import-cota-hoje"
            className="text-text-muted text-[12px] text-center"
          >
            Importações hoje: {importUsage.used} de {importUsage.limit}
          </Text>
        )}

        <Button
          label="Gerar treino com IA"
          onPress={() => handleGenerate()}
          variant="primary"
          icon={<Sparkles size={16} color={colors.textInverse} />}
          disabled={!pdf && images.length === 0 && text.trim().length === 0}
        />
      </ScrollView>

      <ConfirmModal
        visible={!!tooLarge}
        onClose={closeTooLarge}
        title={tooLarge?.title ?? ''}
        message={tooLarge?.message}
        icon={<AlertTriangle size={26} color={colors.warn} />}
        actions={[
          ...(tooLarge?.canFirst
            ? [
                {
                  label: FIRST_WORKOUTS_LABEL,
                  variant: 'primary' as const,
                  onPress: () => {
                    setTooLarge(null);
                    void handleGenerate(FIRST_WORKOUTS);
                  },
                },
              ]
            : []),
          {
            label: SEND_SEPARATELY_LABEL,
            variant: tooLarge?.canFirst ? ('secondary' as const) : ('primary' as const),
            onPress: () => {
              closeTooLarge();
              alert.showAlert(
                tooLarge?.isPdf ? SEND_SEPARATELY_PDF_ALERT : SEND_SEPARATELY_ALERT,
              );
            },
          },
          { label: 'Cancelar', variant: 'ghost' as const, onPress: closeTooLarge },
        ]}
      />
    </Screen>
  );
}

function AddTile({
  icon,
  label,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className="rounded-2xl border border-dashed border-border-strong bg-surface-muted items-center justify-center active:opacity-70"
      style={{ width: 92, height: 92 }}
    >
      <Plus size={16} color={colors.accent} />
      <View className="mt-1">{icon}</View>
      <Text className="text-text-dim text-[10px] mt-1">{label}</Text>
    </Pressable>
  );
}

function FullScreen({ title }: { title: string }) {
  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <View className="flex-1 items-center justify-center px-8 gap-4">
        <ActivityIndicator color={colors.violetSoft} />
        <Text className="text-text-dim text-sm text-center">{title}</Text>
      </View>
    </Screen>
  );
}
