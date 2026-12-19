import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { HassConnect, useAreas, useFloors, useHass, type AreaRegistryEntry, type FloorRegistryEntry } from '@hakit/core';
import type { HassEntities } from 'home-assistant-js-websocket';
import {
  detectHomeAssistantServerUrl,
  getInitialServerUrl,
  hasInheritedHassConnection,
  hasSavedHassTokens,
  isEmbeddedWindow,
  markLiveReconnectReload,
  normalizeServerUrl,
  resolveInitialMode,
  saveMode,
  saveServerUrl,
} from './connectionConfig';
import { MOCK_AREAS, MOCK_FLOORS, applyMockServiceCall, createMockEntities, mapDemoDevices } from './mockData';
import { DashboardContext } from './dashboardContext';
import type { AppMode, CallServiceParams, ConnectionState, DashboardContextValue, DashboardDevice } from './types';

// @hakit/core caches attempted hassUrls in a module-level Set across unmounts.
// Track urls attempted in this runtime so re-entering Live mode with the same URL reloads cleanly.
const attemptedLiveUrls = new Set<string>();

interface ModeControls {
  serverUrl: string;
  detectedServerUrl: string | null;
  isEmbedded: boolean;
  hasInheritedAuth: boolean;
  switchToDemo: () => void;
  switchToLive: (customUrl?: string) => void;
  updateServerUrl: (url: string) => void;
}

function DemoDashboardProvider({ children, controls }: { children: ReactNode; controls: ModeControls }) {
  const [entities, setEntities] = useState<HassEntities>(() => createMockEntities());

  const callService = useCallback(async (params: CallServiceParams) => {
    setEntities(prev => applyMockServiceCall(prev, params));
  }, []);

  const devices = useMemo(() => mapDemoDevices(entities), [entities]);

  const value = useMemo<DashboardContextValue>(
    () => ({
      mode: 'demo',
      connectionStatus: 'demo',
      rawConnectionStatus: 'demo',
      serverUrl: controls.serverUrl,
      detectedServerUrl: controls.detectedServerUrl,
      isEmbedded: controls.isEmbedded,
      hasInheritedAuth: controls.hasInheritedAuth,
      hasSavedTokens: hasSavedHassTokens(controls.serverUrl),
      userName: 'Demo-Benutzer',
      haVersion: 'Demo (Mock-Daten)',
      error: null,
      entities,
      entityCount: Object.keys(entities).length,
      areas: MOCK_AREAS,
      floors: MOCK_FLOORS,
      devices,
      callService,
      switchToDemo: controls.switchToDemo,
      switchToLive: controls.switchToLive,
      updateServerUrl: controls.updateServerUrl,
      logout: controls.switchToDemo,
    }),
    [entities, devices, callService, controls]
  );

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}

function mapConnectionStatus(rawStatus: string, ready: boolean): ConnectionState {
  if (rawStatus === 'connected' && ready) return 'connected';
  if (rawStatus === 'error' || rawStatus === 'disconnected') return 'error';
  return 'connecting';
}

function LiveStoreBridge({ children, controls }: { children: ReactNode; controls: ModeControls }) {
  const entities = useHass(state => state.entities);
  const rawConnectionStatus = useHass(state => state.connectionStatus);
  const ready = useHass(state => state.ready);
  const user = useHass(state => state.user);
  const config = useHass(state => state.config);
  const areasMap = useHass(state => state.areas);
  const floorsMap = useHass(state => state.floors);
  const entitiesRegistry = useHass(state => state.entitiesRegistry);
  const devicesRegistry = useHass(state => state.devices);
  const helpers = useHass(state => state.helpers);
  const enrichedAreas = useAreas();
  const enrichedFloors = useFloors();

  const callService = useCallback(
    async ({ domain, service, entityId, serviceData }: CallServiceParams) => {
      await helpers.callService({
        domain: domain as never,
        service: service as never,
        target: entityId,
        serviceData: serviceData as never,
      });
    },
    [helpers]
  );

  const devices = useMemo<DashboardDevice[]>(() => {
    const areaByEntity = new Map<string, { areaName: string | null; floorName: string | null }>();
    for (const area of enrichedAreas) {
      for (const areaEntity of area.entities) {
        areaByEntity.set(areaEntity.entity_id, {
          areaName: area.name,
          floorName: area.floor?.name ?? null,
        });
      }
    }

    return Object.values(entities)
      .slice(0, 50)
      .map(entity => {
        const domain = entity.entity_id.split('.')[0] ?? 'unknown';
        const regEntry = entitiesRegistry[entity.entity_id];
        const deviceEntry = regEntry?.device_id ? devicesRegistry[regEntry.device_id] : undefined;
        const resolvedAreaId = regEntry?.area_id ?? deviceEntry?.area_id;
        const rawArea = resolvedAreaId ? areasMap[resolvedAreaId] : undefined;
        const rawFloor = rawArea?.floor_id ? floorsMap[rawArea.floor_id] : undefined;
        const enrichedLocation = areaByEntity.get(entity.entity_id);

        return {
          entityId: entity.entity_id,
          name: typeof entity.attributes.friendly_name === 'string' ? entity.attributes.friendly_name : entity.entity_id,
          domain,
          state: entity.state,
          unit: typeof entity.attributes.unit_of_measurement === 'string' ? entity.attributes.unit_of_measurement : undefined,
          areaName: enrichedLocation?.areaName ?? rawArea?.name ?? null,
          floorName: enrichedLocation?.floorName ?? rawFloor?.name ?? null,
          attributes: entity.attributes,
          canToggle: domain === 'light' || domain === 'switch' || domain === 'cover',
        };
      });
  }, [entities, enrichedAreas, entitiesRegistry, devicesRegistry, areasMap, floorsMap]);

  const areas = useMemo<AreaRegistryEntry[]>(() => Object.values(areasMap), [areasMap]);
  const floors = useMemo<FloorRegistryEntry[]>(
    () => enrichedFloors.filter(floor => floor.type === 'floor').map(({ areas: _areas, type: _type, ...floorEntry }) => floorEntry),
    [enrichedFloors]
  );

  const value = useMemo<DashboardContextValue>(
    () => ({
      mode: 'live',
      connectionStatus: mapConnectionStatus(rawConnectionStatus, ready),
      rawConnectionStatus,
      serverUrl: controls.serverUrl,
      detectedServerUrl: controls.detectedServerUrl,
      isEmbedded: controls.isEmbedded,
      hasInheritedAuth: controls.hasInheritedAuth,
      hasSavedTokens: hasSavedHassTokens(controls.serverUrl),
      userName: user?.name ?? null,
      haVersion: config?.version ?? null,
      error: null,
      entities,
      entityCount: Object.keys(entities).length,
      areas,
      floors,
      devices,
      callService,
      switchToDemo: controls.switchToDemo,
      switchToLive: controls.switchToLive,
      updateServerUrl: controls.updateServerUrl,
      logout: helpers.logout,
    }),
    [rawConnectionStatus, ready, controls, user, config, entities, areas, floors, devices, callService, helpers.logout]
  );

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}

function LiveStatusFallback({
  title,
  message,
  serverUrl,
  controls,
}: {
  title: string;
  message: ReactNode;
  serverUrl: string;
  controls: ModeControls;
}) {
  const [urlInput, setUrlInput] = useState(serverUrl);

  return (
    <main className='ha-shell'>
      <section className='ha-card'>
        <div className='ha-card__header'>
          <div>
            <span className='ha-badge ha-badge--live'>Live-Modus</span>
            <h1>{title}</h1>
          </div>
          <button type='button' className='ha-btn ha-btn--secondary' onClick={controls.switchToDemo}>
            Zurück in Demo-Modus
          </button>
        </div>

        <div className='ha-alert'>{message}</div>

        <p className='ha-muted'>
          Ziel-Server: <code>{serverUrl || 'Nicht gesetzt'}</code>
        </p>

        <form
          className='ha-server-form'
          onSubmit={event => {
            event.preventDefault();
            controls.switchToLive(urlInput);
          }}
        >
          <input
            type='url'
            className='ha-input'
            value={urlInput}
            onChange={event => setUrlInput(event.target.value)}
            placeholder='https://dein-home-assistant:8123'
            aria-label='Home Assistant Server-URL'
          />
          <button type='submit' className='ha-btn ha-btn--primary'>
            Erneut verbinden
          </button>
        </form>
      </section>
    </main>
  );
}

function LiveDashboardProvider({ children, controls }: { children: ReactNode; controls: ModeControls }) {
  const normalizedUrl = normalizeServerUrl(controls.serverUrl);

  if (!normalizedUrl) {
    return (
      <LiveStatusFallback
        title='Home-Assistant-Server wählen'
        message='Für den Live-Modus wird eine gültige Home-Assistant-URL (mit http:// oder https://) benötigt.'
        serverUrl={controls.serverUrl}
        controls={controls}
      />
    );
  }

  attemptedLiveUrls.add(normalizedUrl);

  return (
    <HassConnect
      hassUrl={normalizedUrl}
      loading={
        <LiveStatusFallback
          title='Verbindung zu Home Assistant wird hergestellt…'
          message='Authentifizierung und WebSocket-Synchronisation laufen.'
          serverUrl={normalizedUrl}
          controls={controls}
        />
      }
      options={{
        renderError: errorNode => (
          <LiveStatusFallback title='Verbindung fehlgeschlagen' message={errorNode} serverUrl={normalizedUrl} controls={controls} />
        ),
      }}
    >
      <LiveStoreBridge controls={controls}>{children}</LiveStoreBridge>
    </HassConnect>
  );
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const detectedServerUrl = useMemo(() => detectHomeAssistantServerUrl(), []);
  const [serverUrl, setServerUrl] = useState<string>(() => getInitialServerUrl());
  const [mode, setMode] = useState<AppMode>(() => resolveInitialMode(getInitialServerUrl()));

  const isEmbedded = useMemo(() => isEmbeddedWindow(), []);
  const hasInheritedAuth = useMemo(() => hasInheritedHassConnection(), []);

  const switchToDemo = useCallback(() => {
    saveMode('demo');
    setMode('demo');
  }, []);

  const updateServerUrl = useCallback((rawUrl: string) => {
    const normalized = normalizeServerUrl(rawUrl);
    if (normalized) {
      saveServerUrl(normalized);
      setServerUrl(normalized);
    } else if (!rawUrl.trim()) {
      saveServerUrl('');
      setServerUrl(detectHomeAssistantServerUrl() ?? '');
    }
  }, []);

  const switchToLive = useCallback(
    (customUrl?: string) => {
      const targetUrl = customUrl !== undefined ? normalizeServerUrl(customUrl) : (normalizeServerUrl(serverUrl) ?? detectedServerUrl);

      if (!targetUrl) {
        saveMode('live');
        setMode('live');
        return;
      }

      saveServerUrl(targetUrl);
      saveMode('live');
      setServerUrl(targetUrl);

      if (attemptedLiveUrls.has(targetUrl)) {
        markLiveReconnectReload();
        window.location.reload();
        return;
      }

      setMode('live');
    },
    [serverUrl, detectedServerUrl]
  );

  const controls = useMemo<ModeControls>(
    () => ({
      serverUrl,
      detectedServerUrl,
      isEmbedded,
      hasInheritedAuth,
      switchToDemo,
      switchToLive,
      updateServerUrl,
    }),
    [serverUrl, detectedServerUrl, isEmbedded, hasInheritedAuth, switchToDemo, switchToLive, updateServerUrl]
  );

  if (mode === 'live') {
    return <LiveDashboardProvider controls={controls}>{children}</LiveDashboardProvider>;
  }

  return <DemoDashboardProvider controls={controls}>{children}</DemoDashboardProvider>;
}
