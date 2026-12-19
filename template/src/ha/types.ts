import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import type { AreaRegistryEntry, FloorRegistryEntry } from '@hakit/core';

export type AppMode = 'demo' | 'live';

export type ConnectionState = 'demo' | 'connecting' | 'connected' | 'error';

export interface CallServiceParams {
  domain: string;
  service: string;
  entityId?: string;
  serviceData?: Record<string, unknown>;
}

export interface DashboardDevice {
  entityId: string;
  name: string;
  domain: string;
  state: string;
  unit?: string;
  areaName: string | null;
  floorName: string | null;
  attributes: HassEntity['attributes'];
  canToggle: boolean;
}

export interface DashboardContextValue {
  mode: AppMode;
  connectionStatus: ConnectionState;
  rawConnectionStatus: string;
  serverUrl: string;
  detectedServerUrl: string | null;
  isEmbedded: boolean;
  hasInheritedAuth: boolean;
  hasSavedTokens: boolean;
  userName: string | null;
  haVersion: string | null;
  error: string | null;
  entities: HassEntities;
  entityCount: number;
  areas: AreaRegistryEntry[];
  floors: FloorRegistryEntry[];
  devices: DashboardDevice[];
  callService: (params: CallServiceParams) => Promise<void>;
  switchToDemo: () => void;
  switchToLive: (customUrl?: string) => void;
  updateServerUrl: (url: string) => void;
  logout: () => void;
}
