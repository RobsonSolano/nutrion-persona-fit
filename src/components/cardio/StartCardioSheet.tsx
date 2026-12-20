import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { MapPin, PencilLine } from "lucide-react-native";
import * as Haptics from "expo-haptics";
import { FolhaInferior } from "@/components/ui";
import { colors } from "@/lib/theme";
import {
  CARDIO_MODALIDADES,
  modalidade,
  type CardioActivityType,
} from "@/lib/cardioActivity";

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Modo "Lançar manualmente" com a modalidade escolhida. */
  onManual: (tipo: CardioActivityType) => void;
  /** Modo "Iniciar com GPS" (só modalidades com GPS). */
  onGps: (tipo: CardioActivityType) => void;
};

/** "Iniciar cárdio" (CA-01): modalidade + modo. GPS só em corrida, caminhada e bike. */
export default function StartCardioSheet({
  visible,
  onClose,
  onManual,
  onGps,
}: Props) {
  const [tipo, setTipo] = useState<CardioActivityType>("corrida");

  useEffect(() => {
    if (visible) setTipo("corrida");
  }, [visible]);

  const mod = modalidade(tipo);
  const gpsTexto = mod.gps
    ? "Mapa, distância, ritmo e tempo ao vivo, mesmo com a tela bloqueada"
    : "Em ambiente fechado o GPS não mede. Lance manualmente.";
  const manualTexto = `Tempo, distância${mod.temRpm ? ", RPM" : ""} e calorias do painel do aparelho ou do relógio`;

  return (
    <FolhaInferior
      visible={visible}
      onClose={onClose}
      title="Iniciar cárdio"
      subtitle="Escolha a modalidade e como registrar."
      testID="cardio-folha"
      closeTestID="cardio-folha-fechar"
    >
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingTop: 12, gap: 12 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row flex-wrap" style={{ gap: 8 }}>
          {CARDIO_MODALIDADES.map((m) => {
            const ativo = m.tipo === tipo;
            return (
              <Pressable
                key={m.tipo}
                testID={`cardio-modalidade-${m.tipo}`}
                accessibilityState={{ selected: ativo }}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setTipo(m.tipo);
                }}
                className={`rounded-full border px-3.5 py-2 active:opacity-70 ${
                  ativo
                    ? "border-accent bg-accent/15"
                    : "border-border bg-surface-muted"
                }`}
              >
                <Text
                  className={`text-sm font-semibold ${
                    ativo ? "text-accent" : "text-text-dim"
                  }`}
                >
                  {m.rotulo}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Opcao
          testID="cardio-iniciar-gps"
          icone={
            <MapPin
              size={22}
              color={mod.gps ? colors.accent : colors.textMuted}
            />
          }
          cor={mod.gps ? colors.accent : colors.textMuted}
          titulo="Iniciar com GPS"
          descricao={gpsTexto}
          desabilitada={!mod.gps}
          onPress={() => {
            void Haptics.selectionAsync();
            onGps(tipo);
          }}
        />
        <Opcao
          testID="cardio-lancar-manual"
          icone={<PencilLine size={22} color={colors.accent} />}
          cor={colors.accent}
          titulo="Lançar manualmente"
          descricao={manualTexto}
          onPress={() => {
            void Haptics.selectionAsync();
            onManual(tipo);
          }}
        />
      </ScrollView>
    </FolhaInferior>
  );
}

function Opcao({
  testID,
  icone,
  cor,
  titulo,
  descricao,
  selo,
  desabilitada,
  onPress,
}: {
  testID: string;
  icone: React.ReactNode;
  cor: string;
  titulo: string;
  descricao: string;
  selo?: string;
  desabilitada?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={desabilitada}
      className={`rounded-2xl border border-border bg-surface-muted px-4 py-3.5 ${
        desabilitada ? "opacity-50" : "active:opacity-70"
      }`}
    >
      <View className="flex-row items-start gap-3">
        <View
          className="h-12 w-12 rounded-2xl items-center justify-center border"
          style={{ backgroundColor: `${cor}15`, borderColor: `${cor}40` }}
        >
          {icone}
        </View>
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-text text-base font-semibold">{titulo}</Text>
            {selo && (
              <View
                className="rounded-full px-2 py-0.5 border"
                style={{ backgroundColor: `${cor}15`, borderColor: `${cor}50` }}
              >
                <Text
                  className="text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: cor }}
                >
                  {selo}
                </Text>
              </View>
            )}
          </View>
          <Text className="text-text-dim text-[12px] mt-1 leading-relaxed">
            {descricao}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}
