import { useCallback, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { useAlert } from '@/components/GlobalAlertProvider';
import { FotoPesadaError, verificarFoto } from '@/services/desafioCapa';
import { prepararFotoLancamento } from '@/services/desafioFotoLancamento';
import { deveBloquearFoto } from '@/lib/desafioMidia';
import { ImageTooLargeError } from '@/lib/imageCompress';
import { captureError } from '@/lib/sentry';

export type OrigemFoto = 'camera' | 'galeria';

/** Foto do lançamento (câmera ou galeria), já reduzida e aprovada pelo filtro. */
export function useFotoLancamento() {
  const alert = useAlert();
  const [foto, setFoto] = useState<{ uri: string } | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [verificando, setVerificando] = useState(false);
  // `limpar` troca a rodada: o resultado de uma escolha abandonada é ignorado.
  const rodada = useRef(0);
  const ocupado = useRef(false);

  /** Abandona a escolha em andamento e mantém a foto atual. */
  const cancelar = useCallback(() => {
    rodada.current += 1;
    ocupado.current = false;
    setPreparando(false);
    setVerificando(false);
  }, []);

  const limpar = useCallback(() => {
    cancelar();
    setFoto(null);
  }, [cancelar]);

  /** `true` só quando uma foto nova foi aceita. */
  async function escolher(origem: OrigemFoto): Promise<boolean> {
    if (ocupado.current) return false;
    ocupado.current = true;
    const minha = ++rodada.current;
    const atual = () => rodada.current === minha;
    try {
      const permissao =
        origem === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissao.granted) {
        alert.showAlert({
          title: 'Permissão necessária',
          message:
            origem === 'camera'
              ? 'Precisamos da permissão de câmera pra tirar a foto do lançamento.'
              : 'Precisamos da permissão de galeria pra usar a foto no lançamento.',
        });
        return false;
      }
      // Antes de abrir o seletor: em Android lento a volta dele demora.
      setPreparando(true);
      const abrir =
        origem === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
      const escolha = await abrir({ mediaTypes: ['images'], exif: false, allowsEditing: false });
      const asset = escolha.canceled ? undefined : escolha.assets?.[0];
      if (!asset || !atual()) return false;
      const pronta = await prepararFotoLancamento(asset.uri, asset.width, asset.height);
      if (!atual()) return false;
      setPreparando(false);
      setVerificando(true);
      const resposta = await verificarFoto(pronta.base64Filtro, pronta.mimeFiltro);
      if (!atual()) return false;
      if (deveBloquearFoto(resposta)) {
        alert.showAlert({ title: 'Foto não publicada', message: 'Essa foto não pode ser publicada' });
        return false;
      }
      setFoto({ uri: pronta.uri });
      return true;
    } catch (err) {
      if (!atual()) return false;
      if (err instanceof ImageTooLargeError || err instanceof FotoPesadaError) {
        alert.showAlert({ title: 'Foto muito pesada', message: err.message });
      } else {
        captureError(err, { acao: 'desafio-lancamento-foto-escolher' });
        alert.showError(err);
      }
      return false;
    } finally {
      if (atual()) {
        ocupado.current = false;
        setPreparando(false);
        setVerificando(false);
      }
    }
  }

  return { foto, preparando, verificando, escolher, cancelar, limpar };
}
