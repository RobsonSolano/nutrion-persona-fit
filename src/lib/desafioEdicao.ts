// Edição do próprio lançamento (spec 2026-12-20-desafios, DS-72). Lógica pura:
// storage e RPC entram por `DepsEdicao`.
import {
  calcularInicioETotal,
  minutosDoDia,
  montarCamposCheckin,
  type AtividadeRascunho,
  type CabecalhoLancamento,
} from './desafioCheckin';
import { ehOutro } from './challengeLancamento';
import type { MetaFoto } from './desafioDataFoto';
import { colocarArquivo, recusadoPeloServidor } from './desafioEnvio';
import { caminhoFotoLancamento } from './desafioFotoLancamento';
import type { AtividadeCatalogo, DetalheLancamento, PayloadEdicaoCheckin } from '@/types/desafios';

export type RascunhoEdicao = {
  titulo: string;
  dia: string;
  atividades: AtividadeRascunho[];
  cabecalho: CabecalhoLancamento;
};

/** Lançamento gravado → estado do formulário. */
export function rascunhoDoDetalhe(
  detalhe: DetalheLancamento,
  catalogo: AtividadeCatalogo[],
): RascunhoEdicao {
  const atividades = detalhe.activities.map((a): AtividadeRascunho => {
    const atividade = catalogo.find((c) => c.key === a.activity_key) ?? {
      key: a.activity_key,
      label: a.label,
      kind: a.kind,
      category: '',
      max_kmh: null,
      sort: 0,
    };
    return {
      uid: `salva-${a.position}`,
      atividade,
      nomeOutro: ehOutro(atividade) ? a.label : '',
      inicioMin: minutosDoDia(new Date(a.started_at)),
      duracaoMin: a.duration_min,
      distanciaM: a.distance_m,
      calorias: a.calories,
    };
  });
  const auto = calcularInicioETotal(atividades);
  const inicioMin = minutosDoDia(new Date(detalhe.started_at));
  return {
    titulo: detalhe.title,
    dia: detalhe.local_day,
    atividades,
    cabecalho: {
      inicioMin,
      totalMin: detalhe.total_minutes,
      inicioManual: inicioMin !== auto.inicioMin,
      totalManual: detalhe.total_minutes !== auto.totalMin,
    },
  };
}

/** Dias da janela mais o já gravado: ele continua selecionável, quem decide é o servidor. */
export function diasSelecionaveis(permitidos: string[], diaGravado: string | undefined): string[] {
  return diaGravado && !permitidos.includes(diaGravado)
    ? [...permitidos, diaGravado].sort()
    : permitidos;
}

/** JSON `p` de `update_challenge_checkin`. Chamar só depois de `validarCheckin`. */
export function montarPayloadEdicao(f: {
  titulo: string;
  dia: string;
  inicioMin: number;
  totalMin: number;
  atividades: AtividadeRascunho[];
  /** Só quando trocou a foto. */
  fotoNova?: { id: string; meta: MetaFoto };
}): PayloadEdicaoCheckin {
  const campos = montarCamposCheckin({ ...f, foto: f.fotoNova?.meta });
  return f.fotoNova ? { ...campos, photo_file_id: f.fotoNova.id } : campos;
}

export type DepsEdicao<R> = {
  enviarFoto: (path: string, uri: string) => Promise<void>;
  /** Melhor esforço, nunca lança. */
  apagarFoto: (path: string) => Promise<void>;
  editar: (entryId: string, payload: PayloadEdicaoCheckin) => Promise<R>;
};

export type PedidoEdicao = {
  entryId: string;
  challengeId: string;
  userId: string;
  payload: PayloadEdicaoCheckin;
  /** Arquivo local da foto trocada; o nome no storage é `payload.photo_file_id`. */
  fotoNovaUri: string | null;
  /** Caminho da foto gravada hoje. */
  fotoAntiga: string | null;
};

/**
 * Sobe a foto nova (se trocou), grava a edição e só então apaga a foto antiga.
 * Sem resposta não apaga nada: a edição pode ter sido gravada.
 */
export async function executarEdicao<R>(p: PedidoEdicao & { deps: DepsEdicao<R> }): Promise<R> {
  const { deps, payload, fotoNovaUri } = p;
  const novo =
    fotoNovaUri && payload.photo_file_id
      ? caminhoFotoLancamento(p.challengeId, p.userId, payload.photo_file_id)
      : null;

  if (novo && fotoNovaUri) {
    await colocarArquivo(() => deps.enviarFoto(novo, fotoNovaUri));
  }

  let resultado: R;
  try {
    resultado = await deps.editar(p.entryId, payload);
  } catch (e) {
    if (novo && recusadoPeloServidor(e)) await deps.apagarFoto(novo);
    throw e;
  }

  if (novo && p.fotoAntiga && p.fotoAntiga !== novo) await deps.apagarFoto(p.fotoAntiga);
  return resultado;
}
