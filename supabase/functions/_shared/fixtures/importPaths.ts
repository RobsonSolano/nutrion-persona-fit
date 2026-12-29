// Caminhos comuns a importLive.test.ts (grava) e importRespostasReais.test.ts (lê).
import { resolve } from 'node:path';

export const FICHAS = resolve(__dirname, '../../../../tests/fixtures/treino-pdf');
export const RESPOSTAS =
  process.env.IMPORT_RESPOSTAS_DIR ?? resolve(__dirname, 'respostas-reais');
