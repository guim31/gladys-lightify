// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): the lights of a group
// (or of the whole gateway) at a glance, those out of reach first (a bulb
// switched off at the wall stops answering), and two buttons to switch them
// all on or off.
// -----------------------------------------------------------------------------

import { WIDGET_KEY } from './bridge.js';
import { LANGUAGES } from './config.js';
import { groupIds, lightIds, lightName } from './devices.js';
import { ActionFailure, CONNECTION_TEXT, FAILURE, switchedMessage } from './texts.js';

export const TEXT = {
  allLights: {
    en: 'Lightify lights',
    fr: 'Ampoules Lightify',
    de: 'Lightify-Lampen',
    es: 'Luces Lightify',
  },
  summary: {
    en: 'Lights on',
    fr: 'Ampoules allumées',
    de: 'Eingeschaltete Lampen',
    es: 'Luces encendidas',
  },
  on: { en: 'On', fr: 'Allumée', de: 'An', es: 'Encendida' },
  off: { en: 'Off', fr: 'Éteinte', de: 'Aus', es: 'Apagada' },
  unreachable: {
    en: 'Out of reach',
    fr: 'Injoignable',
    de: 'Nicht erreichbar',
    es: 'Inaccesible',
  },
  gateway: { en: 'Gateway', fr: 'Passerelle', de: 'Gateway', es: 'Pasarela' },
  disconnected: {
    en: 'Not connected',
    fr: 'Non connectée',
    de: 'Nicht verbunden',
    es: 'No conectada',
  },
  allOn: { en: 'All on', fr: 'Tout allumer', de: 'Alle an', es: 'Encender todo' },
  allOff: { en: 'All off', fr: 'Tout éteindre', de: 'Alle aus', es: 'Apagar todo' },
  noLight: {
    en: 'No Lightify light found yet.',
    fr: 'Aucune ampoule Lightify trouvée pour le moment.',
    de: 'Noch keine Lightify-Lampe gefunden.',
    es: 'Todavía no se ha encontrado ninguna luz Lightify.',
  },
};

const MAX_ROWS = 10; // the core's limit for a status list

const lang = (language) => (LANGUAGES.includes(language) ? language : 'en');
const short = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * What the widget shows: the group or the light chosen in the settings, every
 * light when none is chosen, nothing (`found: false`) when the chosen device
 * is no longer in the gateway — never every light in its place.
 */
function scope(bridge, settings = {}) {
  const all = [...bridge.lights.values()];
  if (!settings.device) {
    return { found: true, group: null, light: null, lights: all };
  }
  const group = bridge.groups.find(
    (entry) => groupIds(bridge.gladys, entry.number).device === settings.device,
  );
  if (group) {
    return { found: true, group, light: null, lights: group.members };
  }
  const light = all.find((entry) => lightIds(bridge.gladys, entry.mac).device === settings.device);
  if (light) {
    return { found: true, group: null, light, lights: [light] };
  }
  return { found: false, group: null, light: null, lights: [] };
}

const gladysName = (bridge, id) =>
  bridge.gladys.devices?.find((device) => device.external_id === id)?.name;

function row(bridge, light, l) {
  const label = short(
    gladysName(bridge, lightIds(bridge.gladys, light.mac).device) ?? lightName(light, l),
    40,
  );
  if (!light.reachable) {
    return { label, value: TEXT.unreachable[l], color: 'danger' };
  }
  if (!light.on) {
    return { label, value: TEXT.off[l], color: 'neutral' };
  }
  return {
    label,
    value: light.dimmable ? `${TEXT.on[l]} · ${light.brightness} %` : TEXT.on[l],
    color: 'success',
  };
}

// Out of reach first, then on, then off; by name within each.
const rank = (light) => (!light.reachable ? 0 : light.on ? 1 : 2);

export const WIDGETS = {
  [WIDGET_KEY]: {
    get(bridge, { settings = {}, language } = {}) {
      const l = lang(language);
      const { found, group, light, lights } = scope(bridge, settings);
      let heading = TEXT.allLights[l];
      if (group) {
        heading = gladysName(bridge, groupIds(bridge.gladys, group.number).device) ?? group.name;
      } else if (light) {
        heading = gladysName(bridge, settings.device) ?? lightName(light, l);
      }
      const components = [{ type: 'text', variant: 'heading', text: short(heading, 40) }];
      if (!bridge.config?.host) {
        components.push({ type: 'text', text: CONNECTION_TEXT.noHost[l] });
        return { ttl_seconds: 300, components };
      }
      if (bridge.connected === false) {
        components.push({
          type: 'status',
          items: [{ label: TEXT.gateway[l], value: TEXT.disconnected[l], color: 'danger' }],
        });
        return { ttl_seconds: 60, components };
      }
      if (!found) {
        components.push({ type: 'text', text: FAILURE.notFound[l] });
        return { ttl_seconds: 60, components };
      }
      if (lights.length === 0) {
        components.push({ type: 'text', text: TEXT.noLight[l] });
        return { ttl_seconds: 60, components };
      }
      if (settings.show_lights !== false) {
        const sorted = [...lights].sort(
          (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name),
        );
        const lit = lights.filter((light) => light.reachable && light.on).length;
        const items = [
          { label: TEXT.summary[l], value: `${lit} / ${lights.length}`, color: 'info' },
          ...sorted.slice(0, MAX_ROWS - 1).map((light) => row(bridge, light, l)),
        ];
        components.push({ type: 'status', items });
      }
      if (settings.show_buttons !== false) {
        components.push(
          {
            type: 'button',
            label: TEXT.allOn[l],
            icon: 'sun',
            style: 'secondary',
            action: { key: 'all_on' },
          },
          {
            type: 'button',
            label: TEXT.allOff[l],
            icon: 'moon',
            style: 'secondary',
            action: { key: 'all_off' },
          },
        );
      }
      return { ttl_seconds: 60, components };
    },

    async action(bridge, { actionKey, settings = {} }) {
      if (actionKey !== 'all_on' && actionKey !== 'all_off') {
        throw new ActionFailure(FAILURE.noLights);
      }
      if (!bridge.config?.host) {
        throw new ActionFailure(CONNECTION_TEXT.noHost);
      }
      if (bridge.connected === false) {
        throw new ActionFailure(FAILURE.notConnected);
      }
      const { found, lights } = scope(bridge, settings);
      if (!found) {
        throw new ActionFailure(FAILURE.notFound);
      }
      if (lights.length === 0) {
        throw new ActionFailure(FAILURE.noLights);
      }
      const on = actionKey === 'all_on';
      const count = await bridge.switchLights(lights, on);
      bridge.refreshWidget();
      return switchedMessage(on, count);
    },
  },
};
