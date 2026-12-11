// -----------------------------------------------------------------------------
// The integration against the fake gateway: discovery, states, commands,
// lights out of reach, a gateway that stops answering, the reading timer.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMMAND, FLAG } from '../src/protocol.js';
import { RGBW, TUNABLE } from './helpers/fakeGateway.js';
import {
  createAll,
  createWorld,
  groupFeature,
  lastState,
  lightFeature,
  pause,
  until,
} from './helpers/world.js';

test('discovery: six lights and three groups, sensors and switches left out', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  const devices = world.fake.discoveredDevices;
  assert.deepEqual(
    devices.map((d) => d.name),
    [
      'A19 TW 60 01',
      'A19 TW 60 02',
      'A19 TW 60 03',
      'A19 TW 60 04',
      'A19 TW 60 05',
      'A19 TW 60 06',
      'Dining Room (group)',
      'Kitchen (group)',
      'Living Room (group)',
    ],
  );
  const rgbw = devices[0];
  assert.equal(rgbw.external_id, world.gladys.externalIds('light', RGBW[0]).device);
  assert.deepEqual(
    rgbw.features.map((f) => `${f.category}/${f.type}`),
    ['light/binary', 'light/brightness', 'light/temperature', 'light/color'],
  );
  const kelvin = rgbw.features[2];
  assert.deepEqual([kelvin.unit, kelvin.min, kelvin.max], ['kelvin', 1900, 6500]);
  assert.deepEqual(
    devices[2].features.map((f) => f.type),
    ['binary', 'brightness', 'temperature'],
  );
  assert.ok(devices.every((d) => d.should_poll === false && d.poll_frequency === undefined));
  // A group does what its lights do: the RGBW group has colours.
  assert.deepEqual(
    devices[6].features.map((f) => f.type),
    ['binary', 'brightness', 'temperature', 'color'],
  );
  assert.equal(world.fake.connectionStatus.connected, true);
});

test('groups: none, or only the ones listed (by name or number)', async (t) => {
  const none = await createWorld({ config: { import_groups: false } });
  t.after(() => none.stop());
  assert.equal(none.fake.discoveredDevices.length, 6);
  const some = await createWorld({ config: { groups: 'kitchen, 3' } });
  t.after(() => some.stop());
  assert.deepEqual(
    some.fake.discoveredDevices.slice(6).map((d) => d.name),
    ['Kitchen (group)', 'Living Room (group)'],
  );
});

test('states: only for the devices added in Gladys, all of them once added', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  assert.deepEqual(world.fake.states, []);
  await createAll(world);
  assert.equal(lastState(world, lightFeature(world, RGBW[0], 'power')), 1);
  assert.equal(lastState(world, lightFeature(world, RGBW[0], 'brightness')), 100);
  assert.equal(lastState(world, lightFeature(world, RGBW[0], 'temperature')), 2700);
  assert.equal(lastState(world, lightFeature(world, RGBW[0], 'color')), 0xffffff);
  assert.equal(lastState(world, groupFeature(world, 2, 'power')), 1);
  // A read without change publishes nothing.
  const before = world.fake.states.length;
  await world.bridge.read();
  assert.equal(world.fake.states.length, before);
});

test('commands from Gladys reach the light or the group, then the gateway confirms', async (t) => {
  const world = await createWorld({ created: true, config: { transition: '1' } });
  t.after(() => world.stop());
  const set = (id, value) => world.fake.setValue({}, { external_id: id }, value);

  await set(lightFeature(world, RGBW[0], 'power'), 0);
  assert.equal(world.gateway.light(RGBW[0]).on, false);
  assert.equal(lastState(world, lightFeature(world, RGBW[0], 'power')), 0);

  await set(lightFeature(world, RGBW[0], 'brightness'), 40);
  const light = world.gateway.light(RGBW[0]);
  assert.deepEqual([light.on, light.brightness], [true, 40]);
  const sent = world.gateway.commands().at(-1);
  assert.equal(sent.command, COMMAND.LUMINANCE);
  assert.equal(sent.body.readUInt16LE(9), 10, 'one second, in tenths');

  await set(lightFeature(world, RGBW[0], 'color'), 0x00ff80);
  assert.deepEqual(world.gateway.light(RGBW[0]).rgb, [0, 255, 128]);
  // Out of the range of the light: brought back into it.
  await set(lightFeature(world, TUNABLE[0], 'temperature'), 9000);
  assert.equal(world.gateway.light(TUNABLE[0]).kelvin, 6500);

  await set(groupFeature(world, 2, 'power'), 0);
  const group = world.gateway.commands().at(-1);
  assert.equal(group.flag, FLAG.GROUP);
  assert.equal(group.body.readUInt16LE(0), 2);
  assert.ok(TUNABLE.every((mac) => world.gateway.light(mac).on === false));
  await until(
    () => lastState(world, lightFeature(world, TUNABLE[1], 'power')) === 0,
    2000,
    'the read after the command',
  );
  await set(groupFeature(world, 2, 'brightness'), 0);
  assert.equal(world.gateway.commands().at(-1).command, COMMAND.ON_OFF);
});

test('a light out of reach shows off, fires a trigger, and another when back', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  world.gateway.light(TUNABLE[0]).reachable = false;
  await world.bridge.read();
  assert.equal(lastState(world, lightFeature(world, TUNABLE[0], 'power')), 0);
  // The group still has a light on.
  assert.equal(lastState(world, groupFeature(world, 2, 'power')), 1);
  const device = world.gladys.externalIds('light', TUNABLE[0]).device;
  await until(() => world.fake.sceneEvents.length === 1);
  assert.deepEqual(world.fake.sceneEvents[0], {
    key: 'light_unreachable',
    data: { device, name: 'A19 TW 60 03' },
  });
  world.gateway.light(TUNABLE[0]).reachable = true;
  await world.bridge.read();
  await until(() => world.fake.sceneEvents.length === 2);
  assert.equal(world.fake.sceneEvents[1].key, 'light_reachable');
  assert.equal(lastState(world, lightFeature(world, TUNABLE[0], 'power')), 1);
});

test('a gateway that stops answering: status off, commands red, back when it answers', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  world.gateway.answers = false;
  assert.equal(await world.bridge.read(), false);
  assert.equal(world.fake.connectionStatus.connected, false);
  assert.match(world.fake.connectionStatus.message.fr, /ne répond pas/);
  await assert.rejects(
    world.bridge.setValue({}, { external_id: lightFeature(world, RGBW[0], 'power') }, 0),
  );
  world.gateway.answers = true;
  assert.equal(await world.bridge.read(), true);
  assert.equal(world.fake.connectionStatus.connected, true);
});

test('the container reads the gateway by itself, without onPoll', async (t) => {
  const world = await createWorld({ created: true, timers: true, timings: { pollMs: 30 } });
  t.after(() => world.stop());
  world.gateway.light(RGBW[1]).on = false; // switched in the Lightify app
  await until(
    () => lastState(world, lightFeature(world, RGBW[1], 'power')) === 0,
    2000,
    'the timer read',
  );
});

test('onPoll reads only when the last read is old', async (t) => {
  let clock = 1000000;
  const world = await createWorld({ created: true, now: () => clock });
  t.after(() => world.stop());
  const reads = () => world.gateway.received.filter((r) => r.command === COMMAND.ALL_LIGHTS).length;
  const before = reads();
  await world.fake.poll({ external_id: world.gladys.externalIds('light', RGBW[0]).device });
  assert.equal(reads(), before);
  clock += 6000;
  await world.fake.poll({ external_id: world.gladys.externalIds('light', RGBW[0]).device });
  assert.equal(reads(), before + 1);
});

test('no address, or an invalid one: no device, a clear status', async (t) => {
  const none = await createWorld({ config: { host: '' } });
  t.after(() => none.stop());
  assert.deepEqual(none.fake.discoveredDevices, []);
  assert.match(none.fake.connectionStatus.message.en, /Enter the address/);
  const bad = await createWorld({ config: { host: 'http://x' } });
  t.after(() => bad.stop());
  assert.match(bad.fake.connectionStatus.message.de, /ungültig/);
});

test('a new configuration restarts on the new address; a rename republishes', async (t) => {
  const world = await createWorld({ created: true, config: { language: 'fr' } });
  t.after(() => world.stop());
  await world.fake.configUpdated({ host: '127.0.0.1', language: 'fr', import_groups: false });
  await until(() => world.fake.discoveredDevices.length === 6);
  world.gateway.light(RGBW[0]).name = 'Bureau';
  await world.bridge.read();
  assert.equal(world.fake.discoveredDevices[0].name, 'Bureau');
  assert.equal(world.fake.discoveredDevices[0].features[0].name, 'Éclairage');
});

test('Gladys restarted: devices and states sent again', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  const before = world.fake.states.length;
  await world.fake.scanRequest();
  await pause(10);
  assert.ok(world.fake.states.length > before);
});

test('a new address during a read is read at once, not skipped', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  world.gateway.answers = false;
  const stale = world.bridge.read();
  world.gateway.answers = true;
  await world.fake.configUpdated({ host: '127.0.0.1', language: 'en' });
  await stale;
  assert.equal(world.bridge.lights.size, 6);
  assert.equal(world.bridge.connected, true);
});

test('a light the gateway reports as failed makes the command red', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  world.gateway.deviceResult = 1;
  const ack = await world.fake.setValue(
    {},
    { external_id: lightFeature(world, RGBW[0], 'power') },
    0,
  );
  assert.equal(ack.success, false);
});
