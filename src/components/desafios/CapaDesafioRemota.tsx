import { ComponentProps, memo } from 'react';
import { useCapaUrl } from '@/hooks/useCapaUrl';
import CapaDesafio from './CapaDesafio';

type Props = Omit<ComponentProps<typeof CapaDesafio>, 'fotoUri'> & {
  coverPath: string | null | undefined;
};

/** Capa com a foto do desafio; enquanto carrega ou se falhar, mostra a capa pronta. */
function CapaDesafioRemota({ coverPath, ...props }: Props) {
  const { data } = useCapaUrl(coverPath);
  return <CapaDesafio {...props} fotoUri={data} />;
}

export default memo(CapaDesafioRemota);
