import { useEffect } from 'react';
import { useRouter, type Href } from 'expo-router';
import { podeAbrirRotaDesafio } from '@/lib/desafiosLiberacao';
import { useDesafiosLiberado } from './useDesafiosLiberado';

/** Guarda das rotas /desafio/*: não liberado volta à Home. */
export function useGuardaDesafios(): void {
  const router = useRouter();
  const pode = podeAbrirRotaDesafio(useDesafiosLiberado());
  useEffect(() => {
    if (!pode) router.replace('/(tabs)' as Href);
  }, [pode, router]);
}
