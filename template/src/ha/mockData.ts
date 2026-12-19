import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import type { AreaRegistryEntry, FloorRegistryEntry } from '@hakit/core';
import type { CallServiceParams, DashboardDevice } from './types';

const NOW_ISO = new Date().toISOString();
const NOW_SEC = Math.floor(Date.now() / 1000);

const MOCK_CONTEXT = {
  id: 'demo-context',
  parent_id: null,
  user_id: 'demo-user',
};

export const MOCK_FLOORS: FloorRegistryEntry[] = [
  {
    floor_id: 'ground_floor',
    name: 'Erdgeschoss',
    level: 0,
    icon: 'mdi:home-floor-0',
    aliases: [],
    created_at: NOW_SEC,
    modified_at: NOW_SEC,
  },
  {
    floor_id: 'first_floor',
    name: 'Obergeschoss',
    level: 1,
    icon: 'mdi:home-floor-1',
    aliases: [],
    created_at: NOW_SEC,
    modified_at: NOW_SEC,
  },
];

export const MOCK_AREAS: AreaRegistryEntry[] = [
  {
    area_id: 'living_room',
    name: 'Wohnzimmer',
    floor_id: 'ground_floor',
    picture: null,
    aliases: [],
    humidity_entity_id: null,
    icon: 'mdi:sofa',
    labels: [],
    temperature_entity_id: 'sensor.wohnzimmer_temperatur',
    created_at: NOW_SEC,
    modified_at: NOW_SEC,
  },
  {
    area_id: 'kitchen',
    name: 'Küche',
    floor_id: 'ground_floor',
    picture: null,
    aliases: [],
    humidity_entity_id: null,
    icon: 'mdi:stove',
    labels: [],
    temperature_entity_id: null,
    created_at: NOW_SEC,
    modified_at: NOW_SEC,
  },
  {
    area_id: 'bedroom',
    name: 'Schlafzimmer',
    floor_id: 'first_floor',
    picture: null,
    aliases: [],
    humidity_entity_id: null,
    icon: 'mdi:bed',
    labels: [],
    temperature_entity_id: null,
    created_at: NOW_SEC,
    modified_at: NOW_SEC,
  },
];

export const MOCK_ENTITY_AREAS: Record<string, string> = {
  'light.wohnzimmer_decke': 'living_room',
  'light.kueche_arbeitsplatte': 'kitchen',
  'switch.kaffeemaschine': 'kitchen',
  'climate.wohnzimmer_heizung': 'living_room',
  'cover.schlafzimmer_rollladen': 'bedroom',
  'sensor.wohnzimmer_temperatur': 'living_room',
  'binary_sensor.haustuer': 'living_room',
};

function createEntity(entity_id: string, state: string, attributes: HassEntity['attributes']): HassEntity {
  return {
    entity_id,
    state,
    attributes,
    last_changed: NOW_ISO,
    last_updated: NOW_ISO,
    context: MOCK_CONTEXT,
  };
}

export function createMockEntities(): HassEntities {
  return {
    'light.wohnzimmer_decke': createEntity('light.wohnzimmer_decke', 'on', {
      friendly_name: 'Wohnzimmer Deckenlampe',
      brightness: 204,
      color_temp_kelvin: 3200,
      supported_color_modes: ['brightness', 'color_temp'],
      supported_features: 40,
    }),
    'light.kueche_arbeitsplatte': createEntity('light.kueche_arbeitsplatte', 'off', {
      friendly_name: 'Küche Arbeitsplatte',
      supported_color_modes: ['brightness'],
      supported_features: 8,
    }),
    'switch.kaffeemaschine': createEntity('switch.kaffeemaschine', 'off', {
      friendly_name: 'Kaffeemaschine',
      device_class: 'outlet',
    }),
    'climate.wohnzimmer_heizung': createEntity('climate.wohnzimmer_heizung', 'heat', {
      friendly_name: 'Wohnzimmer Thermostat',
      temperature: 21.5,
      current_temperature: 20.8,
      hvac_modes: ['off', 'heat', 'auto'],
      min_temp: 15,
      max_temp: 28,
      unit_of_measurement: '°C',
    }),
    'cover.schlafzimmer_rollladen': createEntity('cover.schlafzimmer_rollladen', 'open', {
      friendly_name: 'Schlafzimmer Rollladen',
      current_position: 100,
      supported_features: 15,
    }),
    'sensor.wohnzimmer_temperatur': createEntity('sensor.wohnzimmer_temperatur', '20.8', {
      friendly_name: 'Wohnzimmer Temperatur',
      device_class: 'temperature',
      unit_of_measurement: '°C',
    }),
    'binary_sensor.haustuer': createEntity('binary_sensor.haustuer', 'off', {
      friendly_name: 'Haustür',
      device_class: 'door',
    }),
  };
}

export function applyMockServiceCall(prev: HassEntities, { domain, service, entityId, serviceData }: CallServiceParams): HassEntities {
  if (!entityId || !prev[entityId]) {
    return prev;
  }

  const current = prev[entityId];
  const updatedAt = new Date().toISOString();
  let nextState = current.state;
  const nextAttributes = { ...current.attributes };

  if (service === 'toggle') {
    if (domain === 'cover') {
      nextState = current.state === 'open' ? 'closed' : 'open';
      nextAttributes.current_position = nextState === 'open' ? 100 : 0;
    } else {
      nextState = current.state === 'on' ? 'off' : 'on';
    }
  } else if (service === 'turn_on') {
    nextState = 'on';
  } else if (service === 'turn_off') {
    nextState = 'off';
  } else if (service === 'open_cover') {
    nextState = 'open';
    nextAttributes.current_position = 100;
  } else if (service === 'close_cover') {
    nextState = 'closed';
    nextAttributes.current_position = 0;
  } else if (service === 'set_temperature' && typeof serviceData?.temperature === 'number') {
    nextAttributes.temperature = serviceData.temperature;
  }

  return {
    ...prev,
    [entityId]: {
      ...current,
      state: nextState,
      attributes: nextAttributes,
      last_changed: nextState !== current.state ? updatedAt : current.last_changed,
      last_updated: updatedAt,
    },
  };
}

export function mapDemoDevices(entities: HassEntities): DashboardDevice[] {
  const areaById = new Map(MOCK_AREAS.map(area => [area.area_id, area]));
  const floorById = new Map(MOCK_FLOORS.map(floor => [floor.floor_id, floor]));

  return Object.values(entities).map(entity => {
    const domain = entity.entity_id.split('.')[0] ?? 'unknown';
    const areaId = MOCK_ENTITY_AREAS[entity.entity_id];
    const area = areaId ? areaById.get(areaId) : undefined;
    const floor = area?.floor_id ? floorById.get(area.floor_id) : undefined;

    return {
      entityId: entity.entity_id,
      name: typeof entity.attributes.friendly_name === 'string' ? entity.attributes.friendly_name : entity.entity_id,
      domain,
      state: entity.state,
      unit: typeof entity.attributes.unit_of_measurement === 'string' ? entity.attributes.unit_of_measurement : undefined,
      areaName: area?.name ?? null,
      floorName: floor?.name ?? null,
      attributes: entity.attributes,
      canToggle: domain === 'light' || domain === 'switch' || domain === 'cover',
    };
  });
}
