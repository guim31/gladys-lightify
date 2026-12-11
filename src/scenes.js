// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+).
//
// Gladys scenes already switch a light, set its brightness or its colour
// through the device features. `fade_light` adds what they cannot: the fade
// of the Lightify gateway, up to an hour (a wake-up light, a slow evening
// dim), with an optional white temperature.
// -----------------------------------------------------------------------------

import { ActionFailure, FAILURE } from './texts.js';

export const MAX_FADE = 3600;
export const KELVIN_RANGE = [1900, 6500];

const empty = (raw) => raw === undefined || raw === null || raw === '';

/** A number typed in a scene: a number or a decimal text (comma accepted). */
function parseNumber(raw) {
  if (typeof raw === 'number') {
    return raw;
  }
  const text = String(raw).trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
}

export function parseFields(fields = {}) {
  const brightness = parseNumber(fields.brightness);
  if (!Number.isInteger(brightness) || brightness < 0 || brightness > 100) {
    throw new ActionFailure(FAILURE.badBrightness);
  }
  const seconds = empty(fields.fade) ? 0 : parseNumber(fields.fade);
  if (!(seconds >= 0 && seconds <= MAX_FADE)) {
    throw new ActionFailure(FAILURE.badFade);
  }
  let kelvin;
  if (!empty(fields.temperature)) {
    kelvin = parseNumber(fields.temperature);
    if (!(kelvin >= KELVIN_RANGE[0] && kelvin <= KELVIN_RANGE[1])) {
      throw new ActionFailure(FAILURE.badTemperature);
    }
  }
  return { brightness, seconds, kelvin };
}

export const SCENE_ACTIONS = {
  async fade_light(bridge, { fields = {} }) {
    if (typeof fields.device !== 'string' || !bridge.targetOf(fields.device)) {
      throw new ActionFailure(FAILURE.notLight);
    }
    await bridge.fade(fields.device, parseFields(fields));
    return {};
  },
};
