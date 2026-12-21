import { Pressable, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import CapaDesafio from '@/components/desafios/CapaDesafio';
import { Input } from '@/components/ui';
import { CAPAS, rotuloCapa, type CapaPreset } from '@/lib/desafioCapas';
import { DESCRICAO_MAX, INICIO_MAX_DIAS, NOME_MAX, type ErrosPasso1, type FormDesafio } from '@/lib/challengeForm';
import { somarDias } from '@/lib/diaLocal';
import { MESES } from '@/lib/cardioFormat';
import { colors } from '@/lib/theme';

type Campos = Pick<FormDesafio, 'capa' | 'nome' | 'descricao' | 'inicio' | 'fim'>;

type Props = {
  valor: Campos;
  onChange: (patch: Partial<Campos>) => void;
  erros?: ErrosPasso1;
  /** 'AAAA-MM-DD' de hoje (o pai calcula uma vez). */
  hoje: string;
};

function rotuloData(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MESES[m - 1]} ${a}`;
}

/** Seletor de dia `< 05 jan 2027 >` em JS (sem date picker), limitado a [min, max]. */
function SeletorDia({
  rotulo,
  valor,
  min,
  max,
  sugestao,
  erro,
  onChange,
  testID,
}: {
  rotulo: string;
  valor: string;
  min: string;
  max: string;
  /** Dia usado quando o campo está vazio e a pessoa toca numa seta. */
  sugestao: string;
  erro?: string;
  onChange: (iso: string) => void;
  testID: string;
}) {
  const vazio = !valor;
  const base = valor || sugestao;
  const anterior = () => onChange(vazio ? sugestao : somarDias(valor, -1));
  const proximo = () => onChange(vazio ? sugestao : somarDias(valor, 1));
  const noMin = !vazio && valor <= min;
  const noMax = !vazio && valor >= max;
  return (
    <View className="flex-1">
      <Text className="text-text-dim text-xs uppercase tracking-widest mb-2">{rotulo}</Text>
      <View
        className={`flex-row items-center justify-between rounded-2xl border bg-surface px-1.5 py-2.5 ${
          erro ? 'border-danger' : 'border-border'
        }`}
      >
        <Pressable
          testID={`${testID}-anterior`}
          accessibilityLabel={`${rotulo}: dia anterior`}
          hitSlop={8}
          disabled={noMin}
          onPress={anterior}
          className={`h-8 w-8 items-center justify-center ${noMin ? 'opacity-30' : 'active:opacity-60'}`}
        >
          <ChevronLeft size={18} color={colors.textDim} />
        </Pressable>
        <Pressable onPress={vazio ? () => onChange(base) : undefined} hitSlop={6}>
          <Text
            testID={`${testID}-rotulo`}
            className={`text-sm font-semibold ${vazio ? 'text-text-muted' : 'text-text'}`}
          >
            {vazio ? 'Escolher' : rotuloData(valor)}
          </Text>
        </Pressable>
        <Pressable
          testID={`${testID}-proximo`}
          accessibilityLabel={`${rotulo}: próximo dia`}
          hitSlop={8}
          disabled={noMax}
          onPress={proximo}
          className={`h-8 w-8 items-center justify-center ${noMax ? 'opacity-30' : 'active:opacity-60'}`}
        >
          <ChevronRight size={18} color={colors.textDim} />
        </Pressable>
      </View>
      {!!erro && <Text className="text-danger text-xs mt-1.5">{erro}</Text>}
    </View>
  );
}

/** Passo 1: capa, nome, descrição e datas. Controlado: valor + onChange. */
export default function PassoCapa({ valor, onChange, erros = {}, hoje }: Props) {
  return (
    <View style={{ gap: 16 }}>
      <CapaDesafio preset={valor.capa} nome={valor.nome.trim() || 'Nome do desafio'} altura={124} raio={20} />

      <View className="flex-row" style={{ gap: 10 }}>
        {CAPAS.map((c: CapaPreset) => {
          const ativa = c === valor.capa;
          return (
            <Pressable
              key={c}
              testID={`desafio-capa-${c}`}
              accessibilityRole="button"
              accessibilityLabel={rotuloCapa(c)}
              accessibilityState={{ selected: ativa }}
              onPress={() => onChange({ capa: c })}
              className="flex-1 active:opacity-80"
              style={{
                borderRadius: 14,
                borderWidth: 2,
                borderColor: ativa ? colors.accent : 'transparent',
                padding: 2,
              }}
            >
              <CapaDesafio preset={c} altura={44} raio={11} mostrarIcone={false} />
            </Pressable>
          );
        })}
      </View>

      <Input
        label="Nome"
        value={valor.nome}
        onChangeText={(t) => onChange({ nome: t })}
        placeholder="Ex.: Squad do Verão"
        maxLength={NOME_MAX}
        error={erros.nome}
        testID="desafio-nome"
      />

      <View>
        <Input
          label="Descrição (opcional)"
          value={valor.descricao}
          onChangeText={(t) => onChange({ descricao: t })}
          placeholder="Ex.: Treinar todo dia até o Carnaval"
          multiline
          maxLength={DESCRICAO_MAX}
          error={erros.descricao}
          testID="desafio-descricao"
        />
        <Text className="text-text-muted text-xs mt-1.5 text-right">
          {valor.descricao.length}/{DESCRICAO_MAX}
        </Text>
      </View>

      <View className="flex-row" style={{ gap: 10 }}>
        <SeletorDia
          rotulo="Começa"
          valor={valor.inicio}
          min={hoje}
          max={somarDias(hoje, INICIO_MAX_DIAS)}
          sugestao={hoje}
          erro={erros.inicio}
          onChange={(inicio) => onChange({ inicio })}
          testID="desafio-inicio"
        />
        <SeletorDia
          rotulo="Termina"
          valor={valor.fim}
          min={valor.inicio}
          max={somarDias(valor.inicio, 365)}
          sugestao={somarDias(valor.inicio, 30)}
          erro={erros.fim}
          onChange={(fim) => onChange({ fim })}
          testID="desafio-fim"
        />
      </View>
    </View>
  );
}
