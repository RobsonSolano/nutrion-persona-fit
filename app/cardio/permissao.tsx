import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { AlertTriangle, MapPin, Lock, Smartphone, X } from 'lucide-react-native';
import { Button, Card, Screen } from '@/components/ui';
import { useAlert } from '@/components/GlobalAlertProvider';
import { colors } from '@/lib/theme';
import { modalidade, tipoDoParametro } from '@/lib/cardioActivity';
import {
  abrirAjustes,
  pedirPermissaoLocalizacao,
  statusPermissaoLocalizacao,
} from '@/services/cardioPermissao';

/** Explica por que precisa da localização ANTES do pedido do sistema (CA-10). */
export default function CardioPermissaoScreen() {
  const router = useRouter();
  const alert = useAlert();
  const params = useLocalSearchParams<{ tipo?: string }>();
  const tipo = tipoDoParametro(params.tipo) ?? 'corrida';
  const mod = modalidade(tipo);

  const [negado, setNegado] = useState(false);
  const [pedindo, setPedindo] = useState(false);
  const seguiu = useRef(false);

  const seguir = useCallback(
    (precisa: boolean) => {
      if (seguiu.current) return;
      seguiu.current = true;
      if (!precisa) {
        alert.showAlert({
          title: 'Localização precisa desligada',
          message:
            'Sem a localização precisa, a distância e o ritmo podem ficar imprecisos. Você pode ligar nos Ajustes.',
          type: 'warning',
        });
      }
      router.replace(`/cardio/ativo?tipo=${tipo}` as Href);
    },
    [alert, router, tipo],
  );

  // Abre direto no estado negado se já foi negada sem poder perguntar; se já
  // estiver concedida, segue.
  const conferir = useCallback(async () => {
    const r = await statusPermissaoLocalizacao();
    if (r.estado === 'concedida') seguir(r.precisa);
    else if (r.estado === 'negada') setNegado(true);
  }, [seguir]);

  useEffect(() => {
    void conferir();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void conferir();
    });
    return () => sub.remove();
  }, [conferir]);

  async function continuar() {
    if (pedindo) return;
    setPedindo(true);
    try {
      const r = await pedirPermissaoLocalizacao();
      if (r.estado === 'concedida') seguir(r.precisa);
      else setNegado(true);
    } finally {
      setPedindo(false);
    }
  }

  const itemBloqueada =
    Platform.OS === 'ios'
      ? 'O iPhone mostra o indicador de localização enquanto o trajeto é gravado.'
      : 'Uma notificação fica fixa enquanto o trajeto é gravado.';

  return (
    <Screen variant="hero" edges={['top', 'bottom']}>
      <View className="flex-row items-center justify-between px-5 py-3 border-b border-border-subtle">
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          testID="cardio-permissao-fechar"
          className="h-10 w-10 rounded-2xl bg-surface-raised border border-border items-center justify-center active:opacity-70"
        >
          <X size={18} color={colors.textDim} />
        </Pressable>
        <Text className="text-text font-semibold">{mod.rotulo} com GPS</Text>
        <View style={{ width: 40 }} />
      </View>

      <View className="flex-1 px-5 pt-8" style={{ gap: 20 }}>
        {negado ? (
          <>
            <View className="items-center" style={{ gap: 12 }}>
              <View
                className="h-16 w-16 rounded-full items-center justify-center border"
                style={{
                  backgroundColor: `${colors.warn}15`,
                  borderColor: `${colors.warn}50`,
                }}
              >
                <AlertTriangle size={30} color={colors.warn} />
              </View>
              <Text
                testID="cardio-permissao-titulo-negado"
                className="text-text text-xl font-bold text-center"
              >
                Sem localização não dá para medir o trajeto
              </Text>
              <Text className="text-text-dim text-sm text-center leading-relaxed">
                Você pode liberar nos Ajustes do aparelho ou lançar a atividade
                à mão com tempo e distância.
              </Text>
            </View>
            <View style={{ gap: 10 }}>
              <Button
                testID="cardio-permissao-ajustes"
                label="Abrir Ajustes"
                onPress={() => {
                  void abrirAjustes();
                }}
              />
              <Button
                testID="cardio-permissao-manual"
                label="Lançar manualmente"
                variant="secondary"
                onPress={() => {
                  router.replace(`/cardio/manual?tipo=${tipo}` as Href);
                }}
              />
            </View>
          </>
        ) : (
          <>
            <View className="items-center" style={{ gap: 12 }}>
              <View
                className="h-16 w-16 rounded-full items-center justify-center border"
                style={{
                  backgroundColor: `${colors.accent}15`,
                  borderColor: `${colors.accent}50`,
                }}
              >
                <MapPin size={30} color={colors.accent} />
              </View>
              <Text
                testID="cardio-permissao-titulo"
                className="text-text text-xl font-bold text-center"
              >
                Precisamos da sua localização durante a atividade
              </Text>
            </View>

            <Card>
              <View style={{ gap: 16 }}>
                <Item
                  icone={<MapPin size={18} color={colors.accent} />}
                  titulo="Só enquanto você registra"
                  texto="Começa quando você toca em Iniciar e para quando toca em Parar."
                />
                <Item
                  icone={<Smartphone size={18} color={colors.accent} />}
                  titulo="Funciona com a tela bloqueada"
                  texto={itemBloqueada}
                />
                <Item
                  icone={<Lock size={18} color={colors.accent} />}
                  titulo="Sua rota é sua"
                  texto="Não aparece para outras pessoas. Seu professor vê os números e o trajeto."
                />
              </View>
            </Card>

            <Button
              testID="cardio-permissao-continuar"
              label="Continuar"
              loading={pedindo}
              onPress={continuar}
            />
            <Text className="text-text-muted text-xs text-center">
              Pedimos só &quot;durante o uso do app&quot;. Nunca &quot;sempre&quot;.
            </Text>
          </>
        )}
      </View>
    </Screen>
  );
}

function Item({
  icone,
  titulo,
  texto,
}: {
  icone: React.ReactNode;
  titulo: string;
  texto: string;
}) {
  return (
    <View className="flex-row items-start gap-3">
      <View className="h-9 w-9 rounded-xl bg-accent/15 items-center justify-center">
        {icone}
      </View>
      <View className="flex-1">
        <Text className="text-text text-sm font-semibold">{titulo}</Text>
        <Text className="text-text-dim text-[12px] mt-0.5 leading-relaxed">
          {texto}
        </Text>
      </View>
    </View>
  );
}
