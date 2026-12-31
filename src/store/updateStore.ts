import { create } from 'zustand';
import type { CheckError } from '@/core/update/check';
import type { Release } from '@/core/update/release';
import type { UpdateErrorCode } from '@/platform/types';

export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'current'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'installing';

export interface UpdateState {
  phase: UpdatePhase;
  /** The newer release, once one has been found. */
  release: Release | null;
  error: CheckError | UpdateErrorCode | 'save' | null;
  /** 0..1, or null while the size is unknown. */
  progress: number | null;
  /** Android sent the user to the "install unknown apps" setting. */
  needsPermission: boolean;
  /** Set by the notification: the settings panel scrolls to the update section. */
  reveal: boolean;
}

export const initialUpdateState: UpdateState = {
  phase: 'idle',
  release: null,
  error: null,
  progress: null,
  needsPermission: false,
  reveal: false,
};

export const useUpdateStore = create<UpdateState>(() => initialUpdateState);
