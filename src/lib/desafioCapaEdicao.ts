// O que fazer com a foto da capa ao salvar o desafio (DS-21). Lógica pura.

export type EdicaoCapa = {
  /** O desafio já tem foto salva. */
  tinhaFoto: boolean;
  /** Há uma foto recém-escolhida (já passou pelo filtro). */
  fotoNova: boolean;
  /** A pessoa tocou numa capa pronta. */
  presetEscolhido: boolean;
  /** Desafio encerrado não muda mais a capa. */
  encerrado: boolean;
};

export type AcaoCapa = 'enviar' | 'remover' | 'nada';

export function acaoCapaAoSalvar(edicao: EdicaoCapa): AcaoCapa {
  const { tinhaFoto, fotoNova, presetEscolhido, encerrado } = edicao;
  if (encerrado) return 'nada';
  if (fotoNova) return 'enviar';
  if (tinhaFoto && presetEscolhido) return 'remover';
  return 'nada';
}

/** Habilita "Salvar" quando só a capa mudou. */
export function temMudancaDeCapa(edicao: EdicaoCapa): boolean {
  return acaoCapaAoSalvar(edicao) !== 'nada';
}

/** A capa que a tela mostra é uma foto (e não uma capa pronta)? */
export function capaEhFoto({ tinhaFoto, fotoNova, presetEscolhido }: EdicaoCapa): boolean {
  return fotoNova || (tinhaFoto && !presetEscolhido);
}
