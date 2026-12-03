/**
 * Linked phones (api#353): sign in to the mobile app by scanning a code.
 *
 *   POST   /api/v1/users/me/devices/pairings              start (fresh second factor)
 *   GET    /api/v1/users/me/devices/pairings/:id          poll while the drawer is open
 *   POST   /api/v1/users/me/devices/pairings/:id/confirm  link (fresh second factor)
 *   DELETE /api/v1/users/me/devices/pairings/:id          cancel
 *   GET    /api/v1/users/me/devices                       linked phones
 *   DELETE /api/v1/users/me/devices/:id                   remove a phone
 *
 * The one-time code is sensitive: it's held only by the drawer and its
 * mutation is reset when the drawer closes (UI-N-02).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client';
import { useSensitiveMutation } from './sensitiveMutation';

export interface PairingStart {
  pairing_id: string;
  code: string;
  server_url: string;
  expires_at: string;
}

export type PairingStatus = 'pending' | 'claimed' | 'confirmed' | 'delivered' | 'cancelled';

export interface Pairing {
  pairing_id: string;
  status: PairingStatus;
  device_name?: string;
  platform?: string;
  match_code?: string;
  expires_at: string;
  expired: boolean;
}

export interface LinkedDevice {
  id: string;
  name: string;
  platform: string;
  linked_at: string;
  expires_at: string;
}

export const devicesKey = {
  all: ['devices'] as const,
  list: ['devices', 'list'] as const,
  pairing: (id: string) => ['devices', 'pairing', id] as const,
};

/** The QR payload the app reads: the server and the one-time code. */
export function pairingLink(p: PairingStart): string {
  const q = new URLSearchParams({ server: p.server_url, code: p.code });
  return `secretsbridge://link?${q.toString()}`;
}

export function useLinkedDevices() {
  return useQuery({
    queryKey: devicesKey.list,
    queryFn: () => api.get<{ items: LinkedDevice[] }>('/api/v1/users/me/devices').then((r) => r.items),
    staleTime: 30_000,
  });
}

export function useStartPairing() {
  return useSensitiveMutation({
    mutationFn: () => api.post<PairingStart>('/api/v1/users/me/devices/pairings', {}),
  });
}

/** Polls every 2 seconds until the pairing is done, cancelled or expired. */
export function usePairing(id: string | undefined) {
  return useQuery({
    queryKey: devicesKey.pairing(id ?? ''),
    queryFn: () => api.get<Pairing>(`/api/v1/users/me/devices/pairings/${encodeURIComponent(id ?? '')}`),
    enabled: !!id,
    gcTime: 0,
    refetchInterval: (q) => {
      const d = q.state.data;
      if (!d) return 2000;
      return d.expired || d.status === 'delivered' || d.status === 'cancelled' ? false : 2000;
    },
  });
}

export function useConfirmPairing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<void>(`/api/v1/users/me/devices/pairings/${encodeURIComponent(id)}/confirm`, {}),
    onSuccess: (_d, id) => qc.invalidateQueries({ queryKey: devicesKey.pairing(id) }),
  });
}

export function useCancelPairing() {
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/api/v1/users/me/devices/pairings/${encodeURIComponent(id)}`),
  });
}

export function useRemoveDevice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/api/v1/users/me/devices/${encodeURIComponent(id)}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: devicesKey.list }),
  });
}
