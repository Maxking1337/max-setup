/// <reference path="../../node_modules/vite/client.d.ts" />
import { loadTokens } from '@hakit/core';
import type { AppMode } from './types';

const MODE_STORAGE_KEY = 'ha_dashboard_mode';
const SERVER_URL_STORAGE_KEY = 'ha_dashboard_server_url';
const RECONNECT_SESSION_KEY = 'ha_dashboard_reconnect';

declare global {
  interface Window {
    hassConnection?: Promise<unknown>;
  }
}

export function hasAuthCallbackInUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('auth_callback') === '1';
}

export function isEmbeddedWindow(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function hasInheritedHassConnection(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.top?.hassConnection);
  } catch {
    return false;
  }
}

export function detectHomeAssistantServerUrl(): string | null {
  if (typeof window === 'undefined') return null;

  const { origin, pathname, protocol } = window.location;
  const isHttp = protocol === 'http:' || protocol === 'https:';
  if (!isHttp) return null;

  if (hasInheritedHassConnection() || pathname.includes('/local/') || hasAuthCallbackInUrl()) {
    return origin;
  }

  return null;
}

export function normalizeServerUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getSavedServerUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(SERVER_URL_STORAGE_KEY);
    return value ? normalizeServerUrl(value) : null;
  } catch {
    return null;
  }
}

export function saveServerUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized = normalizeServerUrl(url);
    if (normalized) {
      window.localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
    } else {
      window.localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions)
  }
}

export function getSavedMode(): AppMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(MODE_STORAGE_KEY);
    return value === 'demo' || value === 'live' ? value : null;
  } catch {
    return null;
  }
}

export function saveMode(mode: AppMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function markLiveReconnectReload(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(RECONNECT_SESSION_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

function consumeLiveReconnectReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const active = window.sessionStorage.getItem(RECONNECT_SESSION_KEY) === '1';
    if (active) {
      window.sessionStorage.removeItem(RECONNECT_SESSION_KEY);
    }
    return active;
  } catch {
    return false;
  }
}

export function getInitialServerUrl(): string {
  const saved = getSavedServerUrl();
  if (saved) return saved;

  const detected = detectHomeAssistantServerUrl();
  if (detected) return detected;

  const envUrl = typeof import.meta.env.VITE_HA_URL === 'string' ? normalizeServerUrl(import.meta.env.VITE_HA_URL) : null;
  return envUrl ?? '';
}

export function resolveInitialMode(initialServerUrl: string): AppMode {
  if (hasAuthCallbackInUrl() || consumeLiveReconnectReload()) {
    return 'live';
  }

  // Local development always starts in Demo mode to prevent unexpected HA login redirects.
  if (import.meta.env.DEV) {
    return 'demo';
  }

  const savedMode = getSavedMode();
  if (savedMode === 'demo') {
    return 'demo';
  }

  if (initialServerUrl) {
    return 'live';
  }

  return 'demo';
}

export function hasSavedHassTokens(serverUrl: string): boolean {
  const normalized = normalizeServerUrl(serverUrl);
  if (!normalized) return false;
  return Boolean(loadTokens(normalized, false));
}
