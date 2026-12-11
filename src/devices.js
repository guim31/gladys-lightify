// -----------------------------------------------------------------------------
// The Gladys devices built from what the gateway reports:
//
//   light  (one per bulb, strip or panel)  light/binary, + light/brightness
//          when dimmable, + light/temperature (kelvin) when tunable white,
//          + light/color when coloured
//   light  (a Lightify plug)               switch/binary
//   group  (one per Lightify group)        the union of what its lights do
//
// A light is keyed on its Zigbee MAC (it never changes, even when the bulb is
// renamed or paired with another gateway), a group on its number in the
// gateway. Sensors and wall switches are left out: the gateway does not
// report their events. Every device is published with should_poll: false:
// the bridge reads the gateway by its own timer.
// -----------------------------------------------------------------------------

import { KIND } from './protocol.js';
import { NAMES } from './texts.js';

export const MODEL = 'Osram Lightify';
export const FEATURE = {
  POWER: 'power',
  BRIGHTNESS: 'brightness',
  TEMPERATURE: 'temperature',
  COLOR: 'color',
};

export const lightIds = (gladys, mac) => gladys.externalIds('light', mac);
export const groupIds = (gladys, number) => gladys.externalIds('group', String(number));

const MAX_NAME = 60;
const clean = (name) => name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);

export const lightName = (light, language) =>
  clean(light.name) || NAMES[language].unnamedLight(light.mac);

export const groupName = (group, language) =>
  group.name
    ? NAMES[language].group(clean(group.name))
    : NAMES[language].unnamedGroup(group.number);

/** What a group can do: the union of its lights (on/off and brightness when empty). */
export function groupCapabilities(members) {
  const dimmable = members.length === 0 || members.some((light) => light.dimmable);
  const tunable = members.filter((light) => light.temperature);
  return {
    kind: 'group',
    dimmable,
    colour: members.some((light) => light.colour),
    temperature: tunable.length > 0,
    minKelvin: tunable.length ? Math.min(...tunable.map((light) => light.minKelvin)) : 0,
    maxKelvin: tunable.length ? Math.max(...tunable.map((light) => light.maxKelvin)) : 0,
  };
}

function feature(ids, key, values) {
  return {
    external_id: ids.feature(key),
    selector: ids.feature(key),
    read_only: false,
    has_feedback: true,
    keep_history: true,
    ...values,
  };
}

/** The features of a light or a group, from its capabilities. */
export function buildFeatures(ids, caps, language) {
  const names = NAMES[language];
  if (caps.kind === KIND.PLUG) {
    return [
      feature(ids, FEATURE.POWER, {
        name: names.plug,
        category: 'switch',
        type: 'binary',
        min: 0,
        max: 1,
      }),
    ];
  }
  const features = [
    feature(ids, FEATURE.POWER, {
      name: names.light,
      category: 'light',
      type: 'binary',
      min: 0,
      max: 1,
    }),
  ];
  if (caps.dimmable) {
    features.push(
      feature(ids, FEATURE.BRIGHTNESS, {
        name: names.brightness,
        category: 'light',
        type: 'brightness',
        unit: 'percent',
        min: 0,
        max: 100,
      }),
    );
  }
  if (caps.temperature) {
    features.push(
      feature(ids, FEATURE.TEMPERATURE, {
        name: names.temperature,
        category: 'light',
        type: 'temperature',
        unit: 'kelvin',
        min: caps.minKelvin,
        max: caps.maxKelvin,
      }),
    );
  }
  if (caps.colour) {
    features.push(
      feature(ids, FEATURE.COLOR, {
        name: names.color,
        category: 'light',
        type: 'color',
        min: 0,
        max: 0xffffff,
        keep_history: false,
      }),
    );
  }
  return features;
}

function device(ids, name, params, features) {
  return {
    name,
    external_id: ids.device,
    selector: ids.device,
    model: MODEL,
    should_poll: false,
    params,
    features,
  };
}

/**
 * Every device of the gateway.
 * @param {object} gladys GladysIntegration (for externalIds)
 * @param {{ lights: object[], groups: object[] }} inventory lights (not
 *   sensors) and the groups to import, each group with its `members`
 * @param {string} language
 */
export function buildDevices(gladys, { lights, groups }, language) {
  const devices = lights.map((light) => {
    const ids = lightIds(gladys, light.mac);
    return device(
      ids,
      lightName(light, language),
      [
        { name: 'mac', value: light.mac },
        { name: 'firmware', value: light.firmware },
      ],
      buildFeatures(ids, light, language),
    );
  });
  for (const group of groups) {
    const ids = groupIds(gladys, group.number);
    devices.push(
      device(
        ids,
        groupName(group, language),
        [{ name: 'group', value: String(group.number) }],
        buildFeatures(ids, groupCapabilities(group.members), language),
      ),
    );
  }
  return devices;
}
