import { useEffect } from 'react';
import { useRouter, type Href } from 'expo-router';
import { podeEntrarNoCardio } from '@/lib/cardioLiberacao';
import { useCardioGpsStore } from '@/stores/useCardioGpsStore';
import { useCardioLiberado } from './useCardioLiberado';

/** Guarda de entrada das rotas de iniciar cárdio: não liberado volta à aba Treino. */
export function useGuardaCardioLiberado(): void {
  const router = useRouter();
  const liberado = useCardioLiberado();
  const fase = useCardioGpsStore((s) => s.fase);
  const pode = podeEntrarNoCardio({ liberado, fase });
  useEffect(() => {
    if (!pode) router.replace('/(tabs)/treino' as Href);
  }, [pode, router]);
}
