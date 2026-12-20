// Rascunho local do cárdio GPS (SQLite). Sem React: a task de localização em
// segundo plano também usa estas funções.

import * as SQLite from 'expo-sqlite';
import type { PontoGps } from '@/lib/cardioGps';
import type { CardioActivityType, PayloadCardioGps } from '@/lib/cardioActivity';
import type { SessaoGps } from '@/lib/cardioSessao';

export type StatusRascunho = 'aberto' | 'finalizado' | 'pendente_envio';

export type Rascunho = {
  id: string;
  userId: string;
  clientId: string;
  tipo: CardioActivityType;
  status: StatusRascunho;
  startedAt: number;
  estado: SessaoGps | null;
  payload: PayloadCardioGps | null;
  ultimoErro: string | null;
  tentativas: number;
  createdAt: number;
  updatedAt: number;
};

type LinhaRascunho = {
  id: string;
  user_id: string;
  client_id: string;
  activity_type: CardioActivityType;
  status: StatusRascunho;
  started_at: number;
  state_json: string;
  payload_json: string | null;
  ultimo_erro: string | null;
  tentativas: number;
  created_at: number;
  updated_at: number;
};

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function abrir(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('cardio.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        create table if not exists cardio_draft (
          id text primary key,
          user_id text not null,
          client_id text not null,
          activity_type text not null,
          status text not null check (status in ('aberto','finalizado','pendente_envio')),
          started_at integer not null,
          state_json text not null,
          payload_json text,
          ultimo_erro text,
          tentativas integer not null default 0,
          created_at integer not null,
          updated_at integer not null
        );
        create table if not exists cardio_draft_points (
          draft_id text not null,
          seq integer not null,
          ts integer not null,
          lat real not null,
          lng real not null,
          alt real,
          acc real not null,
          speed real,
          segment integer not null,
          primary key (draft_id, seq)
        );
      `);
      return db;
    })().catch((e) => {
      dbPromise = null; // permite nova tentativa
      throw e;
    });
  }
  return dbPromise;
}

/** Lê o JSON gravado no disco; o formato é de quem gravou (sem validação). */
function parseJson<T>(texto: string | null): T | null {
  if (!texto) return null;
  try {
    return JSON.parse(texto) as T;
  } catch {
    return null;
  }
}

function paraRascunho(l: LinhaRascunho): Rascunho {
  return {
    id: l.id,
    userId: l.user_id,
    clientId: l.client_id,
    tipo: l.activity_type,
    status: l.status,
    startedAt: l.started_at,
    estado: parseJson<SessaoGps>(l.state_json),
    payload: parseJson<PayloadCardioGps>(l.payload_json),
    ultimoErro: l.ultimo_erro,
    tentativas: l.tentativas,
    createdAt: l.created_at,
    updatedAt: l.updated_at,
  };
}

export async function criarRascunho(i: {
  id: string;
  userId: string;
  clientId: string;
  tipo: CardioActivityType;
  startedAt: number;
  estado: SessaoGps;
}): Promise<void> {
  const db = await abrir();
  const agora = Date.now();
  await db.runAsync(
    `insert into cardio_draft
      (id, user_id, client_id, activity_type, status, started_at, state_json, tentativas, created_at, updated_at)
     values (?, ?, ?, ?, 'aberto', ?, ?, 0, ?, ?)`,
    [i.id, i.userId, i.clientId, i.tipo, i.startedAt, JSON.stringify(i.estado ?? null), agora, agora],
  );
}

/** Grava os pontos numa única transação, com `seq` continuando do maior. */
export async function anexarPontos(draftId: string, pontos: PontoGps[]): Promise<void> {
  if (pontos.length === 0) return;
  const db = await abrir();
  await db.withExclusiveTransactionAsync(async (txn) => {
    const ultimo = await txn.getFirstAsync<{ m: number | null }>(
      'select max(seq) as m from cardio_draft_points where draft_id = ?',
      [draftId],
    );
    let seq = (ultimo?.m ?? -1) + 1;
    for (const p of pontos) {
      await txn.runAsync(
        `insert into cardio_draft_points (draft_id, seq, ts, lat, lng, alt, acc, speed, segment)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [draftId, seq++, p.ts, p.lat, p.lng, p.alt, p.acc, p.speed, p.segment],
      );
    }
    await txn.runAsync('update cardio_draft set updated_at = ? where id = ?', [Date.now(), draftId]);
  });
}

export async function salvarEstado(draftId: string, estado: SessaoGps | null): Promise<void> {
  const db = await abrir();
  await db.runAsync('update cardio_draft set state_json = ?, updated_at = ? where id = ?', [
    JSON.stringify(estado ?? null),
    Date.now(),
    draftId,
  ]);
}

/**
 * O mais recente `aberto` ou `finalizado`. Com `userId`, só o do usuário; sem `userId` (task de
 * localização num processo novo, antes de saber quem está logado), o mais recente do aparelho:
 * o banco SQLite é local ao aparelho/conta e a tela só age depois de conferir o dono.
 */
export async function lerRascunhoAtual(userId?: string): Promise<Rascunho | null> {
  const db = await abrir();
  const filtroDono = userId ? 'and user_id = ?' : '';
  const l = await db.getFirstAsync<LinhaRascunho>(
    `select * from cardio_draft where status in ('aberto','finalizado') ${filtroDono} order by created_at desc limit 1`,
    userId ? [userId] : [],
  );
  return l ? paraRascunho(l) : null;
}

export async function lerPontos(draftId: string): Promise<PontoGps[]> {
  const db = await abrir();
  return db.getAllAsync<PontoGps>(
    'select ts, lat, lng, alt, acc, speed, segment from cardio_draft_points where draft_id = ? order by seq',
    [draftId],
  );
}

export async function marcarFinalizado(
  draftId: string,
  estado: SessaoGps | null,
  ultimoErro: string | null = null,
): Promise<void> {
  const db = await abrir();
  await db.runAsync(
    `update cardio_draft set status = 'finalizado', state_json = ?, ultimo_erro = ?, updated_at = ? where id = ?`,
    [JSON.stringify(estado ?? null), ultimoErro, Date.now(), draftId],
  );
}

export async function marcarPendenteEnvio(draftId: string, payload: PayloadCardioGps): Promise<void> {
  const db = await abrir();
  await db.runAsync(
    `update cardio_draft set status = 'pendente_envio', payload_json = ?, updated_at = ? where id = ?`,
    [JSON.stringify(payload), Date.now(), draftId],
  );
}

/** Pendentes do usuário, do mais antigo ao mais novo. */
export async function listarPendentes(userId: string): Promise<Rascunho[]> {
  const db = await abrir();
  const ls = await db.getAllAsync<LinhaRascunho>(
    `select * from cardio_draft where status = 'pendente_envio' and user_id = ? order by created_at asc`,
    [userId],
  );
  return ls.map(paraRascunho);
}

export async function registrarFalha(draftId: string, erro: string): Promise<void> {
  const db = await abrir();
  await db.runAsync(
    'update cardio_draft set tentativas = tentativas + 1, ultimo_erro = ?, updated_at = ? where id = ?',
    [erro, Date.now(), draftId],
  );
}

export async function apagarRascunho(draftId: string): Promise<void> {
  const db = await abrir();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('delete from cardio_draft_points where draft_id = ?', [draftId]);
    await txn.runAsync('delete from cardio_draft where id = ?', [draftId]);
  });
}

export async function contarPendentes(userId: string): Promise<number> {
  const db = await abrir();
  const r = await db.getFirstAsync<{ n: number }>(
    `select count(*) as n from cardio_draft where status = 'pendente_envio' and user_id = ?`,
    [userId],
  );
  return r?.n ?? 0;
}
