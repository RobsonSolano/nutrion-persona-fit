import { Text, View } from 'react-native';
import { Avatar, Button } from '@/components/ui';
import type { MembroBanido, MembroDesafio } from '@/types/desafios';

type PropsMembros = {
  membros: MembroDesafio[];
  onRemover: (m: MembroDesafio) => void;
  onBanir: (m: MembroDesafio) => void;
  /** Trava os botões enquanto uma ação está em andamento. */
  desabilitado?: boolean;
};

const nomeDe = (nome: string | null) => nome?.trim() || 'Participante';

/** Participantes ativos com Remover e Banir. O dono aparece, mas sem ações. */
export default function ListaMembros({ membros, onRemover, onBanir, desabilitado }: PropsMembros) {
  return (
    <View testID="ajustes-membros" style={{ gap: 10 }}>
      {membros.map((m) => (
        <View
          key={m.user_id}
          testID={`ajustes-membro-${m.user_id}`}
          className="rounded-2xl border border-border bg-surface px-3 py-2.5"
        >
          <View className="flex-row items-center gap-3">
            <Avatar url={m.avatar_url} name={m.full_name} size={36} />
            <Text className="text-text flex-1 text-[15px] font-semibold" numberOfLines={1}>
              {nomeDe(m.full_name)}
            </Text>
            {m.role === 'owner' && (
              <View className="rounded-full border border-violet/40 bg-violet/10 px-2 py-0.5">
                <Text className="text-violet-soft text-[10px] font-bold">ORGANIZADOR</Text>
              </View>
            )}
          </View>
          {m.role !== 'owner' && (
            <View className="mt-2.5 flex-row gap-2">
              <View className="flex-1">
                <Button
                  label="Remover"
                  size="sm"
                  variant="secondary"
                  fullWidth
                  disabled={desabilitado}
                  testID={`ajustes-remover-${m.user_id}`}
                  onPress={() => onRemover(m)}
                />
              </View>
              <View className="flex-1">
                <Button
                  label="Banir"
                  size="sm"
                  variant="danger"
                  fullWidth
                  disabled={desabilitado}
                  testID={`ajustes-banir-${m.user_id}`}
                  onPress={() => onBanir(m)}
                />
              </View>
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

type PropsBanidos = {
  banidos: MembroBanido[];
  onDesbanir: (m: MembroBanido) => void;
  desabilitado?: boolean;
};

/** Banidos do desafio com Desbanir (a pessoa volta a poder pedir entrada). */
export function ListaBanidos({ banidos, onDesbanir, desabilitado }: PropsBanidos) {
  return (
    <View testID="ajustes-banidos" style={{ gap: 10 }}>
      {banidos.map((m) => (
        <View
          key={m.user_id}
          testID={`ajustes-banido-${m.user_id}`}
          className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-3 py-2.5"
        >
          <Avatar url={m.avatar_url} name={m.full_name} size={36} />
          <Text className="text-text flex-1 text-[15px] font-semibold" numberOfLines={1}>
            {nomeDe(m.full_name)}
          </Text>
          <Button
            label="Desbanir"
            size="sm"
            variant="secondary"
            fullWidth={false}
            disabled={desabilitado}
            testID={`ajustes-desbanir-${m.user_id}`}
            onPress={() => onDesbanir(m)}
          />
        </View>
      ))}
    </View>
  );
}
