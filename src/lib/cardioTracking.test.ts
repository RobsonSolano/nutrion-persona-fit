import { describe, expect, it, vi } from 'vitest';

const loc = vi.hoisted(() => ({
  start: vi.fn(async () => {}),
  stop: vi.fn(async () => {}),
  has: vi.fn(async () => true),
}));
vi.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 },
  ActivityType: { Fitness: 3 },
  startLocationUpdatesAsync: loc.start,
  stopLocationUpdatesAsync: loc.stop,
  hasStartedLocationUpdatesAsync: loc.has,
}));

import {
  CARDIO_TASK,
  deLocationObject,
  iniciarRastreio,
  pararRastreio,
} from '@/services/cardioTracking';

const base = { latitude: -23, longitude: -46, altitude: 10, accuracy: 4, speed: 2, heading: 0, altitudeAccuracy: 1 };

describe('deLocationObject', () => {
  it('converte campos', () => {
    expect(deLocationObject({ timestamp: 5, coords: base })).toEqual({
      ts: 5, lat: -23, lng: -46, acc: 4, alt: 10, speed: 2,
    });
  });
  it('nulos e velocidade negativa', () => {
    const l = deLocationObject({
      timestamp: 5,
      coords: { ...base, accuracy: null, altitude: null, speed: -1 },
    });
    expect(l).toMatchObject({ acc: 999, alt: null, speed: null });
  });
  it('velocidade zero é válida', () => {
    expect(deLocationObject({ timestamp: 5, coords: { ...base, speed: 0 } }).speed).toBe(0);
  });
});

describe('opções do rastreio', () => {
  it('liga com as opções certas', async () => {
    await iniciarRastreio('corrida');
    const [nome, o] = loc.start.mock.calls[0] as unknown as [string, Record<string, any>];
    expect(nome).toBe(CARDIO_TASK);
    expect(o.pausesUpdatesAutomatically).toBe(false);
    expect(o.showsBackgroundLocationIndicator).toBe(true);
    expect(o.activityType).toBe(3);
    expect(o.foregroundService.notificationTitle).toMatch(/em andamento/);
    expect(o.foregroundService.killServiceOnDestroy).toBe(false);
  });
  it('pararRastreio só para se ligado e nunca lança', async () => {
    loc.has.mockResolvedValueOnce(false);
    await pararRastreio();
    expect(loc.stop).not.toHaveBeenCalled();
    loc.has.mockResolvedValueOnce(true);
    await pararRastreio();
    expect(loc.stop).toHaveBeenCalledTimes(1);
    loc.has.mockRejectedValueOnce(new Error('x'));
    await expect(pararRastreio()).resolves.toBeUndefined();
  });
});
