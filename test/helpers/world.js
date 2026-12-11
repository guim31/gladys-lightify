// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake Lightify gateway on
// 127.0.0.1, and the integration wired on top through registerHandlers. The
// periodic read is off unless asked; delays are short.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { FakeGateway } from './fakeGateway.js';

process.env.LOG_LEVEL ??= 'silent';

export const FAST_CLIENT = { connectTimeoutMs: 300, answerTimeoutMs: 200 };
export const FAST_BRIDGE = { afterCommandMs: 10, widgetRefreshMs: 0 };

/** Waits until `predicate()` is true (or throws after `timeout` ms). */
export async function until(predicate, timeout = 2000, what = 'condition') {
  const start = Date.now();
  while (!(await predicate())) {
    if (Date.now() - start > timeout) {
      throw new Error(`timed out waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A port where nothing listens. */
async function closedPort() {
  const spare = await new FakeGateway().listen();
  const { port } = spare;
  await spare.close();
  return port;
}

/**
 * @param {object} [options]
 * @param {object} [options.config] raw integration config, merged over host
 * @param {object} [options.gateway] FakeGateway options, or false for no gateway
 * @param {boolean} [options.created] add every discovered device in Gladys
 */
export async function createWorld({
  config = {},
  gateway: gatewayOptions = {},
  timers = false,
  timings = {},
  now,
  created = false,
} = {}) {
  const gateway = gatewayOptions === false ? null : await new FakeGateway(gatewayOptions).listen();
  const port = gateway?.port ?? (await closedPort());
  const gladys = createFakeGladys({
    config: { host: '127.0.0.1', language: 'en', ...config },
  });
  const app = registerHandlers(gladys, {
    port,
    clientTimings: FAST_CLIENT,
    timers,
    timings: { ...FAST_BRIDGE, ...timings },
    now,
  });
  await gladys.connect();
  await app.ready;
  const world = {
    gladys,
    fake: gladys.fake,
    gateway,
    app,
    bridge: app.bridge,
    async stop() {
      app.stop();
      await gateway?.close();
    },
  };
  if (created) {
    await createAll(world);
  }
  return world;
}

/** The user adds every discovered device in Gladys. */
export async function createAll(world) {
  for (const device of world.fake.discoveredDevices) {
    await world.fake.deviceCreated(device);
  }
}

export const lightFeature = (world, mac, key) =>
  world.gladys.externalIds('light', mac).feature(key);
export const groupFeature = (world, number, key) =>
  world.gladys.externalIds('group', String(number)).feature(key);
export const lastState = (world, id) => world.fake.lastState(id);
