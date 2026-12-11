// -----------------------------------------------------------------------------
// The bridge between the Lightify gateway and Gladys. The gateway never pushes
// anything: the bridge reads every light in one request at each interval (and
// the groups every ten minutes), publishes the devices when what the gateway
// holds changes, and only the states that changed. Commands from Gladys go
// out at once, followed by a read a moment later (a group, a fade, a light
// out of reach: what the gateway reports is the truth).
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { GatewayError, LightifyClient } from './client.js';
import { groupWanted } from './config.js';
import { FEATURE, buildDevices, groupCapabilities, groupIds, lightIds } from './devices.js';
import { ProblemLog } from './problems.js';
import { FLAG, KIND, parseGroups, parseLights, request } from './protocol.js';
import {
  ActionFailure,
  CONNECTION_TEXT,
  FAILURE,
  INIT_FAILED,
  checkMessage,
  unreachableMessage,
} from './texts.js';

const logger = createLogger({ name: 'lightify' });

export const TRIGGERS = { UNREACHABLE: 'light_unreachable', REACHABLE: 'light_reachable' };
export const WIDGET_KEY = 'lights_overview';

export const DEFAULT_BRIDGE_TIMINGS = {
  afterCommandMs: 1500, // the read that follows a command
  groupsEveryMs: 10 * 60 * 1000,
  widgetRefreshMs: 10000,
  pollMs: undefined, // the configured interval, unless a test shortens it
};

// Re-send an unchanged state this often: Gladys shows "no recent value" after
// 48 h. The SDK's dedup sends only the states whose heartbeat is due.
export const HEARTBEAT_MS = 6 * 60 * 60 * 1000;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const rgbToInt = ([red, green, blue]) => (red << 16) | (green << 8) | blue;

export class Bridge {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake)
   * @param {(host: string) => LightifyClient} [options.createClient]
   * @param {boolean} [options.timers] the periodic read (off in some tests)
   * @param {object} [options.timings]
   * @param {() => number} [options.now] the clock
   */
  constructor({ gladys, createClient, timers = true, timings = {}, now = () => Date.now() }) {
    this.gladys = gladys;
    this.createClient = createClient ?? ((host, port) => new LightifyClient({ host, port }));
    this.timers = timers;
    this.timings = { ...DEFAULT_BRIDGE_TIMINGS, ...timings };
    this.now = now;
    this.problems = new ProblemLog(logger);
    this.config = null;
    this.client = null;
    this.lights = new Map(); // mac → light as last read
    this.groups = []; // groups to import, each with its members
    this.allGroups = 0; // groups in the gateway, imported or not
    this.others = 0; // sensors and switches left out
    this.features = new Map(); // feature external_id → { device, key, light | group }
    this.states = new Map(); // feature external_id → last known value
    this.devicesKey = null; // what was last published as devices
    this.connected = null; // null until the first read
    this.lastRead = -Infinity;
    this.lastGroups = -Infinity;
    this.reading = null;
    this.readingGroups = false;
    this.offTimers = new Map(); // target → the "off" that ends a fade to 0
    this.pollTimer = null;
    this.afterCommandTimer = null;
    this.widgetTimer = null;
    this.lastWidgetRefresh = -Infinity;
  }

  // --- Life cycle ---------------------------------------------------------

  async start(config) {
    this.stop(); // a second start (two quick connections) must not leave a client behind
    this.config = config;
    if (!config.host) {
      await this.setStatus(
        false,
        config.invalidHost ? CONNECTION_TEXT.invalidHost : CONNECTION_TEXT.noHost,
      );
      logger.info('No Lightify gateway configured yet');
      return;
    }
    logger.info(`Reading the Lightify gateway ${config.host} every ${config.intervalSeconds} s`);
    this.client = this.createClient(config.host, config.port);
    await this.read({ groups: true });
    if (this.timers) {
      this.pollTimer = setInterval(
        () => this.read(),
        this.timings.pollMs ?? config.intervalSeconds * 1000,
      );
      this.pollTimer.unref?.();
    }
  }

  async reconfigure(config) {
    this.stop();
    this.problems.active.clear(); // a new address deserves its own lines
    this.reading = null; // a read of the old address must not stand for the new one
    this.lights.clear();
    this.features.clear();
    this.groups = [];
    this.groupList = undefined;
    this.states.clear();
    this.devicesKey = null;
    this.connected = null;
    this.lastGroups = -Infinity;
    this.gladys.forgetPublishedStates?.();
    await this.start(config);
  }

  /** Gladys restarted, or a scan: the devices and the states again. */
  async resync() {
    this.devicesKey = null;
    this.gladys.forgetPublishedStates?.();
    if (this.config?.host) {
      await this.read({ groups: true });
    }
  }

  stop() {
    clearInterval(this.pollTimer);
    clearTimeout(this.afterCommandTimer);
    clearTimeout(this.widgetTimer);
    this.pollTimer = null;
    this.afterCommandTimer = null;
    this.widgetTimer = null;
    for (const timer of this.offTimers.values()) {
      clearTimeout(timer);
    }
    this.offTimers.clear();
    this.client?.close();
    this.client = null;
  }

  async setStatus(connected, message) {
    try {
      await this.gladys.setConnectionStatus(connected, message);
    } catch (error) {
      logger.debug(`Connection status not sent: ${error.message}`);
    }
  }

  // --- Reading the gateway ---------------------------------------------------

  /** One read of the gateway; concurrent calls share it. Never throws. */
  read({ groups = false } = {}) {
    if (!this.client) {
      return Promise.resolve(false);
    }
    if (this.reading) {
      // A read without the groups is under way: the groups come right after.
      return groups && !this.readingGroups
        ? this.reading.then(() => this.read({ groups: true }))
        : this.reading;
    }
    const reading = this.doRead(groups).finally(() => {
      if (this.reading === reading) {
        this.reading = null;
      }
    });
    this.reading = reading;
    this.readingGroups = groups;
    return reading;
  }

  /** The read Gladys asks for (onPoll): skipped when the last one is recent. */
  poll() {
    if (!this.config) {
      return Promise.resolve(false);
    }
    if (this.now() - this.lastRead < (this.config.intervalSeconds * 1000) / 2) {
      return Promise.resolve(true);
    }
    return this.read();
  }

  async doRead(withGroups) {
    const client = this.client;
    let lights;
    let groups = null;
    try {
      lights = parseLights((await client.request(request.allLights())).body);
      if (withGroups || this.now() - this.lastGroups >= this.timings.groupsEveryMs) {
        groups = parseGroups((await client.request(request.groups())).body);
        this.lastGroups = this.now();
      }
    } catch (error) {
      if (client === this.client) {
        await this.onUnreachable(error);
      }
      return false;
    }
    if (client !== this.client) {
      return false; // reconfigured meanwhile
    }
    this.lastRead = this.now();
    await this.onReachable();
    await this.update(lights, groups);
    return true;
  }

  async onReachable() {
    if (this.connected === true) {
      return;
    }
    if (!this.problems.recover('gateway', 'Lightify gateway answers again')) {
      logger.info(`Connected to the Lightify gateway ${this.config.host}`);
    }
    this.connected = true;
    await this.setStatus(true);
    this.refreshWidget();
  }

  async onUnreachable(error) {
    if (this.problems.active.has('gateway')) {
      // Still down: the first line said it, the attempts go to debug.
      logger.debug(`Lightify gateway still unreachable (${error.message})`);
      return;
    }
    this.problems.fail(
      'gateway',
      this.connected
        ? `Lightify gateway lost (${error.message}), retrying at each interval`
        : `The Lightify gateway ${this.config.host} does not answer (${error.message}), retrying at each interval`,
    );
    if (this.connected !== false) {
      this.connected = false;
      await this.setStatus(false, CONNECTION_TEXT.unreachable);
      this.refreshWidget();
    }
  }

  async update(read, groups) {
    const previous = this.lights;
    const first = previous.size === 0 && this.devicesKey === null;
    this.lights = new Map();
    this.others = 0;
    for (const light of read) {
      if (light.kind === KIND.OTHER) {
        this.others += 1;
      } else {
        this.lights.set(light.mac, light);
      }
    }
    if (groups) {
      this.allGroups = groups.length;
      this.groupList = groups;
    }
    const wanted = this.config.importGroups
      ? (this.groupList ?? []).filter((group) => groupWanted(this.config.groupFilter, group))
      : [];
    const lights = [...this.lights.values()];
    this.groups = wanted.map((group) => ({
      ...group,
      members: lights.filter((light) => light.groups.includes(group.number)),
    }));

    await this.publishDevices();

    // Lights that went out of reach, or came back: a log line and a trigger.
    let changed = false;
    for (const light of lights) {
      const before = previous.get(light.mac);
      if (before && before.reachable !== light.reachable) {
        changed = true;
        this.onReachability(light);
      }
      if (!before || before.on !== light.on) {
        changed = true;
      }
    }
    if (!first && changed) {
      this.refreshWidget();
    }
    await this.publish(this.allStates());
  }

  onReachability(light) {
    const ids = lightIds(this.gladys, light.mac);
    const name =
      this.gladys.devices?.find((device) => device.external_id === ids.device)?.name ?? light.name;
    logger.info(`Lightify light ${name} is ${light.reachable ? 'back in reach' : 'out of reach'}`);
    this.gladys
      .publishSceneEvent(light.reachable ? TRIGGERS.REACHABLE : TRIGGERS.UNREACHABLE, {
        device: ids.device,
        name,
      })
      .catch((error) => logger.warn(`Scene trigger not sent: ${error.message}`));
  }

  /** The devices, published again only when they differ from the last time. */
  async publishDevices() {
    const devices = buildDevices(
      this.gladys,
      { lights: [...this.lights.values()], groups: this.groups },
      this.config.language,
    );
    this.features.clear();
    for (const light of this.lights.values()) {
      this.indexFeatures(lightIds(this.gladys, light.mac), { light: light.mac });
    }
    for (const group of this.groups) {
      this.indexFeatures(groupIds(this.gladys, group.number), { group: group.number });
    }
    const key = JSON.stringify(devices);
    if (key === this.devicesKey) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.devicesKey = key;
      logger.debug(`${devices.length} Lightify devices published`);
    } catch (error) {
      logger.warn(`Devices not published: ${error.message}`);
    }
  }

  indexFeatures(ids, target) {
    for (const key of Object.values(FEATURE)) {
      this.features.set(ids.feature(key), { device: ids.device, key, ...target });
    }
  }

  // --- States -------------------------------------------------------------

  /** [featureId, value] of one light, as Gladys shows it. */
  lightStates(light) {
    const ids = lightIds(this.gladys, light.mac);
    // A light out of reach has lost its power (a wall switch): it is off.
    const entries = [[ids.feature(FEATURE.POWER), light.reachable && light.on ? 1 : 0]];
    if (light.dimmable) {
      entries.push([ids.feature(FEATURE.BRIGHTNESS), clamp(light.brightness, 0, 100)]);
    }
    if (light.temperature && light.kelvin > 0) {
      entries.push([
        ids.feature(FEATURE.TEMPERATURE),
        clamp(light.kelvin, light.minKelvin, light.maxKelvin),
      ]);
    }
    if (light.colour) {
      entries.push([ids.feature(FEATURE.COLOR), rgbToInt(light.rgb)]);
    }
    return entries;
  }

  /** A group: on when one of its lights is; the values of its first light on. */
  groupStates(group) {
    const ids = groupIds(this.gladys, group.number);
    const reachable = group.members.filter((light) => light.reachable);
    const lit = reachable.filter((light) => light.on);
    const pick = (test) => lit.find(test) ?? reachable.find(test);
    const entries = [[ids.feature(FEATURE.POWER), lit.length > 0 ? 1 : 0]];
    const caps = groupCapabilities(group.members);
    const dimmable = pick((light) => light.dimmable);
    if (caps.dimmable && dimmable) {
      entries.push([ids.feature(FEATURE.BRIGHTNESS), clamp(dimmable.brightness, 0, 100)]);
    }
    const tunable = pick((light) => light.temperature && light.kelvin > 0);
    if (caps.temperature && tunable) {
      entries.push([
        ids.feature(FEATURE.TEMPERATURE),
        clamp(tunable.kelvin, caps.minKelvin, caps.maxKelvin),
      ]);
    }
    const coloured = pick((light) => light.colour);
    if (caps.colour && coloured) {
      entries.push([ids.feature(FEATURE.COLOR), rgbToInt(coloured.rgb)]);
    }
    return entries;
  }

  allStates() {
    return [
      ...[...this.lights.values()].flatMap((light) => this.lightStates(light)),
      ...this.groups.flatMap((group) => this.groupStates(group)),
    ];
  }

  /**
   * Remembers [featureId, value] pairs and publishes those of the devices
   * added in Gladys (a state of a device not added yet is dropped by Gladys;
   * onDeviceCreated sends it again).
   */
  async publish(entries) {
    for (const [id, value] of entries) {
      this.states.set(id, value);
    }
    const created = new Set((this.gladys.devices ?? []).map((device) => device.external_id));
    const states = entries
      .filter(([id]) => created.has(this.features.get(id)?.device))
      .map(([id, value]) => ({ device_feature_external_id: id, state: value }));
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
      this.problems.recover('publish', 'States reach Gladys again');
    } catch (error) {
      this.problems.fail('publish', `States not published: ${error.message}`);
    }
  }

  /** A device was added in Gladys: its states again (Gladys dropped them). */
  async onDeviceCreated(device) {
    const id = device?.external_id;
    await this.publish(
      [...this.states].filter(([feature]) => this.features.get(feature)?.device === id),
    );
    this.refreshWidget();
  }

  refreshWidget() {
    if (this.widgetTimer) {
      return;
    }
    const wait = this.lastWidgetRefresh + this.timings.widgetRefreshMs - this.now();
    const run = () => {
      this.widgetTimer = null;
      this.lastWidgetRefresh = this.now();
      try {
        this.gladys.requestWidgetRefresh(WIDGET_KEY);
      } catch (error) {
        logger.debug(`Widget refresh not requested: ${error.message}`);
      }
    };
    if (wait <= 0) {
      run();
      return;
    }
    this.widgetTimer = setTimeout(run, wait);
    this.widgetTimer.unref?.();
  }

  // --- Commands from Gladys ---------------------------------------------------

  /** The light or group behind a device external id, or null. */
  targetOf(deviceId) {
    for (const light of this.lights.values()) {
      if (lightIds(this.gladys, light.mac).device === deviceId) {
        return { light: light.mac, caps: light };
      }
    }
    for (const group of this.groups) {
      if (groupIds(this.gladys, group.number).device === deviceId) {
        return { group: group.number, caps: groupCapabilities(group.members) };
      }
    }
    return null;
  }

  async send(message) {
    if (!this.client) {
      throw new ActionFailure(
        this.config?.invalidHost ? CONNECTION_TEXT.invalidHost : CONNECTION_TEXT.noHost,
      );
    }
    // A new command on a target cancels the "off" that ends a fade, on it, on
    // its groups (a light) or on its lights (a group).
    for (const key of this.relatedKeys(message)) {
      clearTimeout(this.offTimers.get(key));
      this.offTimers.delete(key);
    }
    let answer;
    try {
      answer = await this.client.request(message);
    } catch (error) {
      if (error instanceof GatewayError && error.reason === 'refused') {
        throw new ActionFailure(FAILURE.refused);
      }
      throw new ActionFailure(FAILURE.notConnected);
    }
    // A command to a light: one record, its address and a result byte.
    if (message.flag === FLAG.LIGHT && answer.body.length >= 11 && answer.body[10] !== 0) {
      throw new ActionFailure(FAILURE.refused);
    }
  }

  relatedKeys(message) {
    const keyOf = (to) => request.onOff(to, false).body.subarray(0, 8).toString('hex');
    const keys = [message.body.subarray(0, 8).toString('hex')];
    if (message.flag === FLAG.LIGHT) {
      const mac = Buffer.from(message.body.subarray(0, 8)).reverse().toString('hex');
      for (const group of this.lights.get(mac)?.groups ?? []) {
        keys.push(keyOf({ group }));
      }
    } else {
      const number = message.body.readUInt16LE(0);
      for (const light of this.lights.values()) {
        if (light.groups.includes(number)) {
          keys.push(keyOf({ light: light.mac }));
        }
      }
    }
    return keys;
  }

  /** Switches a target off once a fade to 0 is over (in case 0 % only dims). */
  offAfter(to, seconds) {
    const message = request.onOff(to, false);
    const key = message.body.subarray(0, 8).toString('hex');
    const timer = setTimeout(
      () => {
        this.offTimers.delete(key);
        this.send(message).catch((error) =>
          logger.debug(`Off after fade not sent: ${error.message}`),
        );
      },
      seconds * 1000 + 500,
    );
    timer.unref?.();
    this.offTimers.set(key, timer);
  }

  /** Reads the gateway again shortly after a command (once for a burst). */
  readSoon(seconds = 0) {
    clearTimeout(this.afterCommandTimer);
    // After the transition: a value read halfway would make the slider jump.
    const delay = Math.max(this.timings.afterCommandMs, Math.min(seconds, 5) * 1000 + 500);
    this.afterCommandTimer = setTimeout(() => {
      this.afterCommandTimer = null;
      this.read();
    }, delay);
    this.afterCommandTimer.unref?.();
  }

  /** What Gladys believes right after a command, before the gateway confirms. */
  async expect(deviceId, values) {
    const entries = [];
    for (const [feature, target] of this.features) {
      if (target.device === deviceId && values[target.key] !== undefined) {
        entries.push([feature, values[target.key]]);
      }
    }
    await this.publish(entries);
  }

  async setValue(device, feature, value) {
    const known = this.features.get(feature?.external_id);
    const target = known && this.targetOf(known.device);
    if (!target) {
      throw new Error(`Unknown feature ${feature?.external_id}`);
    }
    const to = target.light !== undefined ? { light: target.light } : { group: target.group };
    const seconds = this.config.transition;
    const number = Number(value);
    logger.info(
      `Command: ${known.key} of ${target.light !== undefined ? `light ${target.light}` : `group ${target.group}`} → ${value}`,
    );
    switch (known.key) {
      case FEATURE.POWER:
        await this.send(request.onOff(to, number > 0));
        await this.expect(known.device, { power: number > 0 ? 1 : 0 });
        break;
      case FEATURE.BRIGHTNESS: {
        const percent = Math.round(clamp(number || 0, 0, 100));
        if (percent === 0) {
          await this.send(request.onOff(to, false));
          await this.expect(known.device, { power: 0 });
        } else {
          await this.send(request.luminance(to, percent, seconds));
          await this.expect(known.device, { power: 1, brightness: percent });
        }
        break;
      }
      case FEATURE.TEMPERATURE: {
        const kelvin = Math.round(
          clamp(number || target.caps.minKelvin, target.caps.minKelvin, target.caps.maxKelvin),
        );
        await this.send(request.temperature(to, kelvin, seconds));
        await this.expect(known.device, { temperature: kelvin });
        break;
      }
      case FEATURE.COLOR: {
        const rgb = clamp(Math.round(number) || 0, 0, 0xffffff);
        await this.send(request.colour(to, rgb, seconds));
        await this.expect(known.device, { color: rgb });
        break;
      }
      default:
        throw new Error(`Unknown feature ${feature.external_id}`);
    }
    this.readSoon(known.key === FEATURE.POWER ? 0 : seconds);
  }

  /**
   * The scene action: a brightness (0 = off) reached over `seconds`, with an
   * optional white temperature. A light that is off starts from 1 %.
   */
  async fade(deviceId, { brightness, kelvin, seconds }) {
    const target = this.targetOf(deviceId);
    if (!target) {
      throw new ActionFailure(FAILURE.notLight);
    }
    const to = target.light !== undefined ? { light: target.light } : { group: target.group };
    logger.info(`Scene: ${deviceId} → ${brightness} % in ${seconds} s`);
    if (brightness === 0) {
      // Off: dim down over the fade (when dimmable), then switch off.
      if (target.caps.dimmable && seconds > 0) {
        await this.send(request.luminance(to, 0, seconds));
        this.offAfter(to, seconds);
      } else {
        await this.send(request.onOff(to, false));
      }
      await this.expect(deviceId, { power: 0 });
      this.readSoon();
      return;
    }
    const isOn = this.states.get(this.featureOf(deviceId, FEATURE.POWER)) === 1;
    if (!target.caps.dimmable) {
      await this.send(request.onOff(to, true));
      await this.expect(deviceId, { power: 1 });
      this.readSoon();
      return;
    }
    if (!isOn) {
      await this.send(request.luminance(to, 1, 0));
    }
    if (kelvin !== undefined && target.caps.temperature) {
      const value = Math.round(clamp(kelvin, target.caps.minKelvin, target.caps.maxKelvin));
      await this.send(request.temperature(to, value, 0)); // at the start
      await this.expect(deviceId, { temperature: value });
    }
    await this.send(request.luminance(to, brightness, seconds));
    await this.expect(deviceId, { power: 1, brightness });
    this.readSoon();
  }

  featureOf(deviceId, key) {
    for (const [feature, target] of this.features) {
      if (target.device === deviceId && target.key === key) {
        return feature;
      }
    }
    return null;
  }

  /** Switches lights on or off one by one (the widget buttons). Returns how many. */
  async switchLights(lights, on) {
    const targets = lights.filter((light) => light.reachable && light.on !== on);
    if (targets.length === 0) {
      return 0;
    }
    logger.info(`Widget: ${targets.length} Lightify lights ${on ? 'on' : 'off'}`);
    for (const light of targets) {
      await this.send(request.onOff({ light: light.mac }, on));
      await this.expect(lightIds(this.gladys, light.mac).device, { power: on ? 1 : 0 });
    }
    this.readSoon();
    return targets.length;
  }

  // --- The "Test the connection" action ---------------------------------------

  async check() {
    if (!this.config) {
      throw new ActionFailure(INIT_FAILED);
    }
    if (!this.config.host) {
      throw new ActionFailure(
        this.config.invalidHost ? CONNECTION_TEXT.invalidHost : CONNECTION_TEXT.noHost,
      );
    }
    const ok = await this.read({ groups: true });
    if (!ok) {
      logger.info('Connection test: the gateway does not answer');
      throw new ActionFailure(unreachableMessage(this.config.host));
    }
    const lights = [...this.lights.values()];
    const result = {
      host: this.config.host,
      lights: lights.length,
      reachable: lights.filter((light) => light.reachable).length,
      groups: this.allGroups,
      others: this.others,
    };
    logger.info(
      `Connection test: ${result.lights} lights (${result.reachable} reachable), ${result.groups} groups`,
    );
    return checkMessage(result);
  }
}
