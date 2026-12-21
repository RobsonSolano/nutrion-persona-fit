import { useMemo } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';
import {
  LIMITE_PONTOS_FORMA,
  LIMITE_TETO_DIA,
  PASSOS_TEMPO,
  type FormPersonalizado,
} from '@/lib/challengeScoring';
import { colors } from '@/lib/theme';
import type { AtividadeCatalogo } from '@/types/desafios';

type Props = {
  valor: FormPersonalizado;
  onChange: (v: FormPersonalizado) => void;
  /** Catálogo de atividades (já ordenado). Vazio/undefined: a forma "por atividade" mostra aviso. */
  catalogo: AtividadeCatalogo[] | undefined;
  /** Mensagem de validação a mostrar (só depois de tentar continuar). */
  erro?: string | null;
};

/** Texto digitado -> inteiro >= 0 ou null (vazio). Só dígitos. */
export function lerNumero(texto: string): number | null {
  const d = texto.replace(/\D/g, '');
  return d === '' ? null : Number(d);
}

function CampoPontos({
  valor,
  onChange,
  max,
  testID,
  largura = 56,
}: {
  valor: number | null;
  onChange: (n: number | null) => void;
  max: number;
  testID: string;
  largura?: number;
}) {
  return (
    <TextInput
      testID={testID}
      value={valor == null ? '' : String(valor)}
      onChangeText={(t) => onChange(lerNumero(t))}
      keyboardType="number-pad"
      maxLength={String(max).length}
      placeholder="0"
      placeholderTextColor={colors.textMuted}
      selectTextOnFocus
      className="rounded-xl border border-border bg-surface-muted text-text text-center font-bold"
      style={{ width: largura, height: 38, fontSize: 15, paddingVertical: 0 }}
    />
  );
}

function CartaoForma({
  titulo,
  descricao,
  ligado,
  onLigado,
  testID,
  children,
  direita,
}: {
  titulo: string;
  descricao?: string;
  ligado: boolean;
  onLigado: (v: boolean) => void;
  testID: string;
  children?: React.ReactNode;
  direita?: React.ReactNode;
}) {
  return (
    <View className="rounded-2xl border border-border bg-surface px-3.5 py-3">
      <View className="flex-row items-center" style={{ gap: 10 }}>
        <Switch
          testID={testID}
          value={ligado}
          onValueChange={onLigado}
          trackColor={{ false: colors.borderStrong, true: colors.accentDeep }}
          thumbColor={ligado ? colors.accent : colors.textDim}
          accessibilityLabel={`${titulo}: ${ligado ? 'ligado' : 'desligado'}`}
        />
        <View className="flex-1">
          <Text className="text-text text-sm font-bold">{titulo}</Text>
          {!!descricao && <Text className="text-text-muted text-xs">{descricao}</Text>}
        </View>
        {ligado ? direita : null}
      </View>
      {ligado ? children : null}
    </View>
  );
}

/** Agrupa o catálogo por categoria mantendo a ordem de `sort`. */
function agrupar(catalogo: AtividadeCatalogo[]): { categoria: string; itens: AtividadeCatalogo[] }[] {
  const grupos: { categoria: string; itens: AtividadeCatalogo[] }[] = [];
  for (const a of catalogo) {
    const g = grupos.find((x) => x.categoria === a.category);
    if (g) g.itens.push(a);
    else grupos.push({ categoria: a.category, itens: [a] });
  }
  return grupos;
}

/**
 * Editor do modo Personalizado (DS-19): três formas combináveis e o máximo por
 * dia. Controlado: não guarda estado próprio; a validação fica no pai
 * (`validarPersonalizado`).
 */
export default function EditorPersonalizado({ valor, onChange, catalogo, erro }: Props) {
  const grupos = useMemo(() => agrupar(catalogo ?? []), [catalogo]);
  const { porLancamento, porAtividade, porTempo, maximoPorDia } = valor;

  return (
    <View style={{ gap: 10 }}>
      <CartaoForma
        titulo="Por lançamento"
        descricao="Cada atividade lançada"
        ligado={porLancamento.ligado}
        onLigado={(ligado) => onChange({ ...valor, porLancamento: { ...porLancamento, ligado } })}
        testID="desafio-forma-lancamento"
        direita={
          <View className="flex-row items-center" style={{ gap: 6 }}>
            <CampoPontos
              testID="desafio-pontos-lancamento"
              valor={porLancamento.pontos}
              max={LIMITE_PONTOS_FORMA}
              onChange={(pontos) => onChange({ ...valor, porLancamento: { ...porLancamento, pontos } })}
            />
            <Text className="text-text-muted text-xs">pts</Text>
          </View>
        }
      />

      <CartaoForma
        titulo="Por atividade"
        descricao="Cada modalidade com seu valor"
        ligado={porAtividade.ligado}
        onLigado={(ligado) => onChange({ ...valor, porAtividade: { ...porAtividade, ligado } })}
        testID="desafio-forma-atividade"
      >
        <View className="mt-2.5 border-t border-border-subtle pt-1.5">
          {grupos.length === 0 && (
            <Text className="text-text-muted text-xs py-2">Carregando as modalidades...</Text>
          )}
          {grupos.map((g) => (
            <View key={g.categoria} className="mt-1.5">
              <Text className="text-text-muted text-[11px] uppercase tracking-widest mb-1">{g.categoria}</Text>
              {g.itens.map((a) => (
                <View key={a.key} className="flex-row items-center py-1" style={{ gap: 8 }}>
                  <Text className="text-text text-[13px] flex-1" numberOfLines={1}>
                    {a.label}
                  </Text>
                  <CampoPontos
                    testID={`desafio-pontos-atividade-${a.key}`}
                    valor={porAtividade.regras[a.key] ?? null}
                    max={LIMITE_PONTOS_FORMA}
                    onChange={(pontos) =>
                      onChange({
                        ...valor,
                        porAtividade: { ...porAtividade, regras: { ...porAtividade.regras, [a.key]: pontos } },
                      })
                    }
                  />
                  <Text className="text-text-muted text-xs">pts</Text>
                </View>
              ))}
            </View>
          ))}
          {grupos.length > 0 && (
            <Text className="text-text-muted text-[11px] mt-2">
              {'Em branco = 0. "Outro" também tem valor e segue sem km e kcal.'}
            </Text>
          )}
        </View>
      </CartaoForma>

      <CartaoForma
        titulo="Por tempo"
        ligado={porTempo.ligado}
        onLigado={(ligado) => onChange({ ...valor, porTempo: { ...porTempo, ligado } })}
        testID="desafio-forma-tempo"
        direita={
          <View className="flex-row items-center" style={{ gap: 6 }}>
            <CampoPontos
              testID="desafio-pontos-tempo"
              valor={porTempo.pontos}
              max={LIMITE_PONTOS_FORMA}
              onChange={(pontos) => onChange({ ...valor, porTempo: { ...porTempo, pontos } })}
            />
            <Text className="text-text-muted text-xs">pts a cada</Text>
          </View>
        }
      >
        <View className="mt-2.5 flex-row items-center" style={{ gap: 6 }}>
          {PASSOS_TEMPO.map((n) => {
            const ativo = porTempo.passoMin === n;
            return (
              <Pressable
                key={n}
                testID={`desafio-passo-tempo-${n}`}
                accessibilityRole="button"
                accessibilityState={{ selected: ativo }}
                onPress={() => onChange({ ...valor, porTempo: { ...porTempo, passoMin: n } })}
                className={`flex-1 items-center rounded-xl border py-2 ${
                  ativo ? 'border-accent bg-accent/15' : 'border-border bg-surface-muted'
                }`}
              >
                <Text className={`text-[13px] font-bold ${ativo ? 'text-accent' : 'text-text-dim'}`}>{n}</Text>
              </Pressable>
            );
          })}
          <Text className="text-text-muted text-xs">min</Text>
        </View>
      </CartaoForma>

      <View className="rounded-2xl border border-border bg-surface px-3.5 py-3 flex-row items-center" style={{ gap: 10 }}>
        <View className="flex-1">
          <Text className="text-text text-sm font-bold">Máximo por dia</Text>
          <Text className="text-text-muted text-xs">Por pessoa, obrigatório</Text>
        </View>
        <CampoPontos
          testID="desafio-maximo-dia"
          valor={maximoPorDia}
          max={LIMITE_TETO_DIA}
          largura={72}
          onChange={(n) => onChange({ ...valor, maximoPorDia: n })}
        />
        <Text className="text-text-muted text-xs">pts</Text>
      </View>

      {!!erro && (
        <Text testID="desafio-erro-personalizado" className="text-danger text-xs">
          {erro}
        </Text>
      )}
    </View>
  );
}
