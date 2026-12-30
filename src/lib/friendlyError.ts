// Tradução de erro técnico para texto amigável. Vive em src/lib (puro, sem
// React) para ser testável; quem exibe é o GlobalAlertProvider.showError.
//
// Regra do app: toda falha mostrada ao usuário passa por aqui — via
// `alert.showError(err)`, ou `friendlyMessage(err)` quando a tela tem título
// próprio. Montar o alerta com `err.message` vaza o erro cru: foi o que fez o
// "502 · 400: Failed to validate JSON" do Groq aparecer na tela de refeição
// em 2026-11-09.

import { MSG_CARDIO } from '@/lib/cardioActivity';
import { mensagemDesafio } from '@/lib/desafiosErro';

export const INSTABILIDADE =
  'Tivemos uma instabilidade neste recurso. Por favor, tente novamente mais tarde.';

/** Sinais de mensagem técnica. Conservador: só termos que nenhum texto
 *  escrito para o usuário usaria. */
const TECHNICAL_MARKERS =
  /\bjson\b|failed_generation|failed to validate|violates|constraint|row-level security|undefined|cannot read|is not a function|non-2xx|stack trace|exception/i;

/** Marcadores de falha de rede (fetch do React Native e do navegador). */
export const MARCADORES_REDE = ['network request failed', 'fetch failed', 'failed to fetch'];

/** PostgrestError do supabase-js é objeto simples { message, ... }, não Error. */
export function mensagemDoErro(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null) {
    const { message } = err as { message?: unknown };
    if (typeof message === 'string') return message;
  }
  return String(err);
}

/**
 * Traduz mensagem técnica de erro em algo amigável pra mostrar pro user.
 * Erros 4xx/5xx genéricos viram "Tivemos uma instabilidade...". Erros
 * conhecidos (email duplicado, senha fraca, rate limit, etc) ganham
 * mensagem específica.
 */
export function parseError(err: unknown): { title: string; message: string } {
  const raw = mensagemDoErro(err);
  const lower = raw.toLowerCase();

  // Casos conhecidos com mensagem própria.
  if (
    lower.includes('email_already_registered') ||
    lower.includes('already registered') ||
    lower.includes('user already')
  ) {
    return {
      title: 'E-mail já cadastrado',
      message:
        'Esse e-mail já tem uma conta no Persona Fit. Confira se digitou certo (um caractere sobrando no fim é comum), use outro e-mail ou faça login com a conta existente.',
    };
  }
  if (lower.includes('invalid_email')) {
    return {
      title: 'E-mail inválido',
      message:
        'Confira o endereço de e-mail (ex: nome@dominio.com) e tente de novo.',
    };
  }
  if (lower.includes('invalid_birth_year')) {
    return {
      title: 'Ano de nascimento inválido',
      message: 'Informe um ano entre 1900 e o ano atual (ex: 1999).',
    };
  }
  if (lower.includes('weak_password')) {
    return {
      title: 'Senha fraca',
      message: 'A senha precisa ter pelo menos 8 caracteres.',
    };
  }
  if (lower.includes('invalid_body')) {
    return {
      title: 'Campos obrigatórios',
      message: 'Preencha e-mail, senha e nome do aluno antes de cadastrar.',
    };
  }
  if (lower.includes('create_user_failed')) {
    return {
      title: 'Não consegui criar o acesso do aluno',
      message:
        'Verifique se o e-mail é válido (ex: nome@dominio.com) e se a senha tem pelo menos 8 caracteres, e tente de novo.',
    };
  }
  if (lower.includes('student_limit_reached')) {
    return {
      title: 'Limite atingido',
      message:
        'Você atingiu o limite de alunos cadastrados. Pra aumentar, entre em contato com o suporte.',
    };
  }
  if (lower.includes('cref_required')) {
    return {
      title: 'Credencial obrigatória',
      message: 'Informe seu CREF (Educação Física) ou CRN (Nutrição).',
    };
  }
  // Códigos da RPC log_cardio_activity (mantenha a grafia da migration).
  const cardio: [string, string][] = [
    ['cardio_tipo_invalido', MSG_CARDIO.tipo],
    ['cardio_origem_invalida', MSG_CARDIO.origem],
    ['cardio_duracao_invalida', MSG_CARDIO.duracaoServidor],
    ['cardio_distancia_invalida', MSG_CARDIO.distancia],
    ['cardio_velocidade_impossivel', MSG_CARDIO.velocidade],
    ['cardio_rpm_invalido', MSG_CARDIO.rpm],
    ['cardio_calorias_invalidas', MSG_CARDIO.calorias],
    ['cardio_data_futura', MSG_CARDIO.futuro],
    ['cardio_tempo_movimento_invalido', MSG_CARDIO.tempoMovimento],
    ['cardio_rota_invalida', MSG_CARDIO.rota],
    ['cardio_parciais_invalidas', MSG_CARDIO.parciais],
  ];
  for (const [codigo, message] of cardio) {
    if (lower.includes(codigo)) return { title: 'Confira os números', message };
  }
  // Códigos dos Desafios (RPCs de desafio e lançamento).
  const desafio = mensagemDesafio(raw);
  if (desafio) return desafio;
  if (lower.includes('rate_limit') || lower.match(/^429\b/)) {
    // Extrai segundos do detail (ex: "Aguarda ~45s e tenta de novo")
    const secondsMatch = raw.match(/~?(\d+)\s*s\b/);
    const seconds = secondsMatch ? Number(secondsMatch[1]) : null;
    return {
      title: 'Muitas requisições',
      message: seconds
        ? `Aguarde ~${seconds}s e tenta de novo. Se continuar, tente mais tarde.`
        : 'Aguarde alguns segundos e tenta de novo. Se continuar, tente mais tarde.',
    };
  }
  if (lower.includes('daily_limit') || lower.includes('limit reached')) {
    // Mensagens de cota: tenta extrair o detalhe do server.
    const cleaned = raw
      .replace(/^4\d{2}\s*·\s*/, '')
      .replace(/^daily_limit:?\s*/i, '')
      .replace(/^\{.*\}$/, '');
    return {
      title: 'Limite diário',
      message: cleaned || 'Você atingiu o limite diário desse recurso.',
    };
  }
  if (
    lower.includes('sessão expirada') ||
    lower.includes('session expired') ||
    lower.includes('jwt expired')
  ) {
    return {
      title: 'Sessão expirada',
      message: 'Sua sessão expirou. Faça login novamente pra continuar.',
    };
  }
  if (lower.includes('permission denied')) {
    return {
      title: 'Permissão negada',
      message: 'Verifique as permissões do app nas configurações do celular.',
    };
  }
  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid_credentials') ||
    lower.includes('invalid email or password')
  ) {
    return {
      title: 'Login inválido',
      message: 'Usuário e/ou senha incorreto.',
    };
  }
  if (MARCADORES_REDE.some((m) => lower.includes(m))) {
    return {
      title: 'Sem conexão',
      message:
        'Verifique sua internet e tente novamente. Se o problema persistir, tente mais tarde.',
    };
  }

  // Erros HTTP genéricos: "500 · ..." ou "404 · ..."
  const httpMatch = raw.match(/^(\d{3})\s*·/);
  if (httpMatch) {
    const code = httpMatch[1];
    if (code.startsWith('5')) {
      return {
        title: 'Instabilidade',
        message: INSTABILIDADE,
      };
    }
    if (code === '404') {
      return {
        title: 'Não encontrado',
        message: 'O que você procura não foi encontrado.',
      };
    }
    if (code === '403' || code === '401') {
      return {
        title: 'Acesso negado',
        message:
          'Você não tem permissão pra essa ação ou sua sessão expirou.',
      };
    }
    if (code.startsWith('4')) {
      return {
        title: 'Não conseguimos processar',
        message:
          'A requisição não pôde ser processada. Confira os dados e tente de novo.',
      };
    }
  }

  // Texto técnico que chegou sem prefixo HTTP: erro JS (TypeError…), texto
  // longo demais pra ser mensagem nossa, vazio, ou com termo do Groq/Postgres/
  // runtime. Nunca é amigável — vira instabilidade.
  if (
    !raw.trim() ||
    raw.length > 200 ||
    /^[A-Z][a-zA-Z]+Error\b/.test(raw) ||
    TECHNICAL_MARKERS.test(raw)
  ) {
    return { title: 'Algo deu errado', message: INSTABILIDADE };
  }

  // Default: mostra a mensagem original (provavelmente já é amigável).
  return { title: 'Algo deu errado', message: raw };
}

/** Só a mensagem amigável — para `Alert.alert(tituloDeContexto, msg)`, onde o
 *  título da tela ("Não consegui salvar") é mais útil que o genérico. */
export function friendlyMessage(err: unknown): string {
  return parseError(err).message;
}
