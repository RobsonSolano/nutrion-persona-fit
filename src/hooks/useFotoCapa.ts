import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useAlert } from '@/components/GlobalAlertProvider';
import { FotoPesadaError, prepararFotoCapa, verificarFoto } from '@/services/desafioCapa';
import { caminhoCapa, deveBloquearFoto } from '@/lib/desafioMidia';
import { ImageTooLargeError } from '@/lib/imageCompress';
import { queryKeys } from '@/lib/queryKeys';
import { captureError } from '@/lib/sentry';
import { useAuth } from './useAuth';
import { invalidarChaves } from './desafioCache';
import { invalidarMeusDesafios } from './useMeusDesafios';

/** Foto de capa escolhida na galeria, já reduzida e aprovada pelo filtro. */
export function useFotoCapa() {
  const alert = useAlert();
  const [fotoUri, setFotoUri] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [verificando, setVerificando] = useState(false);
  // `limpar` troca a rodada: o resultado de uma escolha abandonada é ignorado.
  const rodada = useRef(0);
  const ocupado = useRef(false);

  const limpar = useCallback(() => {
    rodada.current += 1;
    ocupado.current = false;
    setFotoUri(null);
    setPreparando(false);
    setVerificando(false);
  }, []);

  async function escolher() {
    if (ocupado.current) return;
    ocupado.current = true;
    const minha = ++rodada.current;
    const atual = () => rodada.current === minha;
    try {
      const permissao = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissao.granted) {
        alert.showAlert({
          title: 'Permissão necessária',
          message: 'Precisamos da permissão de galeria pra usar a foto na capa.',
        });
        return;
      }
      // Antes de abrir o seletor: em Android lento a volta dele demora.
      setPreparando(true);
      const escolha = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        exif: false,
        // No iOS o recorte do seletor é sempre quadrado: o 16:9 sai do manipulator.
        allowsEditing: Platform.OS === 'android',
        aspect: [16, 9],
      });
      const asset = escolha.canceled ? undefined : escolha.assets?.[0];
      if (!asset || !atual()) return;
      const pronta = await prepararFotoCapa(asset.uri, asset.width, asset.height);
      if (!atual()) return;
      setPreparando(false);
      setVerificando(true);
      const resposta = await verificarFoto(pronta.base64Filtro, pronta.mimeFiltro);
      if (!atual()) return;
      if (deveBloquearFoto(resposta)) {
        alert.showAlert({ title: 'Foto não publicada', message: 'Essa foto não pode ser publicada' });
        return;
      }
      setFotoUri(pronta.uri);
    } catch (err) {
      if (!atual()) return;
      if (err instanceof ImageTooLargeError || err instanceof FotoPesadaError) {
        alert.showAlert({ title: 'Foto muito pesada', message: err.message });
      } else {
        captureError(err, { acao: 'desafio-capa-escolher' });
        alert.showError(err);
      }
    } finally {
      if (atual()) {
        ocupado.current = false;
        setPreparando(false);
        setVerificando(false);
      }
    }
  }

  return { fotoUri, verificando, ocupada: preparando || verificando, escolher, limpar };
}

/**
 * Depois de enviar ou tirar a foto. O caminho da capa é fixo, então a URL
 * assinada em cache precisa ser invalidada para a foto nova aparecer.
 */
export function useInvalidarCapa() {
  const { user } = useAuth();
  const userId = user?.id ?? 'none';
  const qc = useQueryClient();
  return useCallback(
    async (challengeId: string) => {
      // O detalhe primeiro: sem `cover_path`, ninguém rebusca a URL de um arquivo apagado.
      await Promise.all([
        invalidarChaves(qc, [queryKeys.desafioDetalhe(challengeId)]),
        invalidarMeusDesafios(qc, userId),
      ]);
      await invalidarChaves(qc, [queryKeys.desafioCapaUrl(caminhoCapa(challengeId))]);
    },
    [qc, userId],
  );
}
