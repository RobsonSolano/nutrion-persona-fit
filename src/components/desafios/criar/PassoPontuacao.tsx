import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SlidersHorizontal } from 'lucide-react-native';
import {
  explicarPontos,
  validarPersonalizado,
  type FormPersonalizado,
  type Lancamento,
  type ModoPontuacao,
  type ModoPronto,
  type RegraPontuacao,
} from '@/lib/challengeScoring';
import { descricaoModoPronto } from '@/lib/challengeForm';
import { colors } from '@/lib/theme';
import type { AtividadeCatalogo } from '@/types/desafios';
import EditorPersonalizado from './EditorPersonalizado';

type Props = {
  modo: ModoPontuacao;
  onModo: (m: ModoPontuacao) => void;
  personalizado: FormPersonalizado;
  onPersonalizado: (v: FormPersonalizado) => void;
  catalogo: AtividadeCatalogo[] | undefined;
  /** Regra já validada (null = Personalizado inválido). O pai calcula com `regraDoForm`. */
  regra: RegraPontuacao | null;
  /** Mostra o erro do Personalizado (só depois de tentar continuar). */
  mostrarErro?: boolean;
};

const MODOS: { valor: ModoPronto; rotulo: string }[] = [
  { valor: 'presenca', rotulo: 'Presença' },
  { valor: 'minutos', rotulo: 'Minutos' },
  { valor: 'calorias', rotulo: 'Calorias' },
  { valor: 'distancia', rotulo: 'Distância' },
];

/** Exemplo da prévia: modo pronto usa corrida de 40 min, 5 km e 300 kcal. */
const EXEMPLO_PRONTO: Lancamento = {
  activity_key: 'corrida',
  kind: 'dist',
  duration_min: 40,
  distance_m: 5000,
  calories: 300,
  rotuloAtividade: 'corrida',
};

/**
 * Passo 2: como pontua. Controlado (valor + onChange), sem estado de servidor,
 * para a edição (T14) reaproveitar.
 */
export default function PassoPontuacao({
  modo,
  onModo,
  personalizado,
  onPersonalizado,
  catalogo,
  regra,
  mostrarErro = false,
}: Props) {
  const erro = useMemo(() => {
    if (modo !== 'personalizado') return null;
    const r = validarPersonalizado(personalizado);
    return r.ok ? null : r.mensagem;
  }, [modo, personalizado]);

  const exemplo = useMemo(() => {
    if (!regra) return null;
    if (modo !== 'personalizado') {
      return { titulo: 'Exemplo: corrida de 40 min, 5 km, 300 kcal', ...explicarPontos(regra, EXEMPLO_PRONTO) };
    }
    // Personalizado: km e kcal não entram. Usa a primeira modalidade com valor, senão a corrida.
    const chave = Object.keys(regra.activity_rules)[0] ?? 'corrida';
    const item = catalogo?.find((a) => a.key === chave);
    const rotulo = (item?.label ?? 'Corrida').toLowerCase();
    const l: Lancamento = {
      activity_key: chave,
      kind: (item?.kind as Lancamento['kind']) ?? 'dist',
      duration_min: 40,
      distance_m: null,
      calories: null,
      rotuloAtividade: rotulo,
    };
    return { titulo: `Exemplo: ${rotulo} de 40 min`, ...explicarPontos(regra, l) };
  }, [modo, regra, catalogo]);

  return (
    <View style={{ gap: 12 }}>
      <View className="flex-row flex-wrap" style={{ gap: 8 }}>
        {MODOS.map((m) => {
          const ativo = modo === m.valor;
          return (
            <Pressable
              key={m.valor}
              testID={`desafio-modo-${m.valor}`}
              accessibilityRole="button"
              accessibilityState={{ selected: ativo }}
              onPress={() => onModo(m.valor)}
              className={`rounded-full border px-3.5 py-2 ${
                ativo ? 'border-accent bg-accent/15' : 'border-border bg-surface'
              }`}
            >
              <Text className={`text-[13px] font-semibold ${ativo ? 'text-accent' : 'text-text-dim'}`}>
                {m.rotulo}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          testID="desafio-modo-personalizado"
          accessibilityRole="button"
          accessibilityState={{ selected: modo === 'personalizado' }}
          onPress={() => onModo('personalizado')}
          className={`flex-row items-center rounded-full border px-3.5 py-2 ${
            modo === 'personalizado' ? 'border-accent bg-accent/15' : 'border-border bg-surface'
          }`}
          style={{ gap: 6 }}
        >
          <SlidersHorizontal size={13} color={modo === 'personalizado' ? colors.accent : colors.textDim} />
          <Text
            className={`text-[13px] font-semibold ${
              modo === 'personalizado' ? 'text-accent' : 'text-text-dim'
            }`}
          >
            Personalizado
          </Text>
        </Pressable>
      </View>

      {modo === 'personalizado' ? (
        <EditorPersonalizado
          valor={personalizado}
          onChange={onPersonalizado}
          catalogo={catalogo}
          erro={mostrarErro ? erro : null}
        />
      ) : (
        <View className="rounded-2xl border border-border bg-surface px-4 py-3.5">
          <Text className="text-text text-sm font-bold">{MODOS.find((m) => m.valor === modo)?.rotulo}</Text>
          <Text testID="desafio-modo-descricao" className="text-text-dim text-[13px] mt-1">
            {descricaoModoPronto(modo)}
          </Text>
        </View>
      )}

      <View className="rounded-2xl border border-border bg-surface-muted px-4 py-3">
        {exemplo ? (
          <>
            <Text className="text-text-muted text-xs">{exemplo.titulo}</Text>
            <Text testID="desafio-exemplo-pontos" className="text-accent text-base font-bold mt-1">
              {exemplo.texto}
            </Text>
          </>
        ) : (
          <Text className="text-text-muted text-xs">
            Preencha as formas de pontuar para ver um exemplo.
          </Text>
        )}
      </View>
    </View>
  );
}
