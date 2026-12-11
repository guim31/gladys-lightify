// -----------------------------------------------------------------------------
// The "Test the connection" action, the scene action and the widget: a real
// success is green (resolved), every failure red (thrown with a message in the
// four languages).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { COMMAND } from '../src/protocol.js';
import { RGBW, TUNABLE } from './helpers/fakeGateway.js';
import { createWorld, lastState, lightFeature } from './helpers/world.js';

const LANGS = ['en', 'fr', 'de', 'es'];
const assertFailure = (ack) => {
  assert.equal(ack.success, false);
  for (const lang of LANGS) {
    assert.equal(typeof ack.error[lang], 'string', `error.${lang}`);
  }
};

test('check: lights, reachable ones, groups, sensors left out', async (t) => {
  const world = await createWorld();
  t.after(() => world.stop());
  world.gateway.light(TUNABLE[1]).reachable = false;
  const ack = await world.fake.action('check', {});
  assert.equal(ack.success, true);
  assert.equal(
    ack.data.message.en,
    'Connected to 127.0.0.1: 6 lights (5 reachable), 3 groups. 3 sensors or switches left out.',
  );
  assert.match(ack.data.message.fr, /6 ampoules \(5 joignables\), 3 groupes/);
});

test('check: no address, or a gateway that does not answer, is red', async (t) => {
  const none = await createWorld({ config: { host: '' } });
  t.after(() => none.stop());
  const empty = await none.fake.action('check', {});
  assertFailure(empty);
  assert.match(empty.error.fr, /Saisissez l'adresse/);

  const down = await createWorld({ gateway: false });
  t.after(() => down.stop());
  const ack = await down.fake.action('check', {});
  assertFailure(ack);
  assert.match(ack.error.en, /No answer from the Lightify gateway at 127\.0\.0\.1/);
  assert.equal(down.fake.connectionStatus.connected, false);
});

test('scene action: a fade from off starts at 1 %, then reaches the target', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  world.gateway.light(TUNABLE[0]).on = false;
  await world.bridge.read();
  const device = world.gladys.externalIds('light', TUNABLE[0]).device;
  const ack = await world.fake.sceneAction('fade_light', {
    device,
    brightness: 80,
    fade: 1800,
    temperature: 3000,
  });
  assert.equal(ack.success, true);
  const sent = world.gateway.commands().map((r) => [r.command, r.body.subarray(8).toString('hex')]);
  assert.deepEqual(sent, [
    [COMMAND.LUMINANCE, '010000'], // 1 % at once
    [COMMAND.TEMPERATURE, 'b80b0000'], // 3000 K at once (the light was off)
    [COMMAND.LUMINANCE, '505046'], // 80 % over 1800 s (18000 tenths)
  ]);
  assert.equal(lastState(world, lightFeature(world, TUNABLE[0], 'brightness')), 80);

  // Off, over a fade: brightness 0 with the transition.
  await world.fake.sceneAction('fade_light', { device, brightness: 0, fade: 60 });
  assert.equal(world.gateway.commands().at(-1).body.subarray(8).toString('hex'), '005802');
  assert.equal(world.gateway.light(TUNABLE[0]).on, false);
  // 0 % is assumed to switch off (python-lightify); an explicit "off" follows
  // the fade anyway, unless another command comes first.
  assert.equal(world.bridge.offTimers.size, 1);
  await world.fake.setValue({}, { external_id: lightFeature(world, TUNABLE[0], 'power') }, 1);
  assert.equal(world.bridge.offTimers.size, 0);
  // A fade of a group to 0, then one of its lights switched on: not switched off later.
  await world.fake.sceneAction('fade_light', {
    device: world.gladys.externalIds('group', '2').device,
    brightness: 0,
    fade: 60,
  });
  assert.equal(world.bridge.offTimers.size, 1);
  await world.fake.setValue({}, { external_id: lightFeature(world, TUNABLE[1], 'power') }, 1);
  assert.equal(world.bridge.offTimers.size, 0);

  // A group, at once, without temperature.
  const group = world.gladys.externalIds('group', '1').device;
  assert.equal(
    (await world.fake.sceneAction('fade_light', { device: group, brightness: 30 })).success,
    true,
  );
  assert.ok(RGBW.every((mac) => world.gateway.light(mac).brightness === 30));
});

test('scene action: every mistake is red', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  const device = world.gladys.externalIds('light', RGBW[0]).device;
  assertFailure(await world.fake.sceneAction('fade_light', { device: 'nope', brightness: 50 }));
  assertFailure(await world.fake.sceneAction('fade_light', { device, brightness: 150 }));
  assertFailure(await world.fake.sceneAction('fade_light', { device, brightness: 50, fade: 4000 }));
  assertFailure(
    await world.fake.sceneAction('fade_light', { device, brightness: 50, temperature: 1000 }),
  );
  world.gateway.answers = false;
  const ack = await world.fake.sceneAction('fade_light', { device, brightness: 50 });
  assertFailure(ack);
  assert.match(ack.error.fr, /ne répond pas/);
  world.gateway.answers = true;
  world.gateway.refuse = 0x15;
  const refused = await world.fake.sceneAction('fade_light', { device, brightness: 50 });
  assertFailure(refused);
  assert.match(refused.error.en, /refused/);
  assert.deepEqual(world.fake.sceneEvents, []);
});

test('widget: the lights of a group, out of reach first, and the all on / all off buttons', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  world.gateway.light(TUNABLE[1]).reachable = false;
  world.gateway.light(TUNABLE[0]).brightness = 35;
  await world.bridge.read();
  const settings = { device: world.gladys.externalIds('group', '2').device };
  const ack = await world.fake.widgetGet('lights_overview', { settings, language: 'fr' });
  assert.equal(ack.success, true);
  const { content } = ack.data;
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components[0].text, 'Kitchen (group)');
  const status = content.components.find((c) => c.type === 'status');
  assert.deepEqual(
    status.items.map((i) => [i.label, i.value, i.color]),
    [
      ['Ampoules allumées', '1 / 2', 'info'],
      ['A19 TW 60 04', 'Injoignable', 'danger'],
      ['A19 TW 60 03', 'Allumée · 35 %', 'success'],
    ],
  );
  const buttons = content.components.filter((c) => c.type === 'button');
  assert.deepEqual(
    buttons.map((b) => [b.label, b.action.key]),
    [
      ['Tout allumer', 'all_on'],
      ['Tout éteindre', 'all_off'],
    ],
  );

  const tap = await world.fake.widgetAction('lights_overview', 'all_off', {}, { settings });
  assert.equal(tap.success, true);
  assert.equal((tap.data.message ?? tap.data).fr, '1 ampoule éteinte');
  assert.equal(world.gateway.light(TUNABLE[0]).on, false);

  // Every light, without the optional blocks.
  const all = await world.fake.widgetGet('lights_overview', {
    settings: { show_lights: false, show_buttons: false },
    language: 'de',
  });
  assert.deepEqual(
    all.data.content.components.map((c) => c.type),
    ['text'],
  );
  assert.equal(all.data.content.components[0].text, 'Lightify-Lampen');

  world.gateway.answers = false;
  await world.bridge.read();
  const offline = await world.fake.widgetGet('lights_overview', { settings, language: 'en' });
  assert.deepEqual(validateWidgetContent(offline.data.content), []);
  assert.equal(offline.data.content.components[1].items[0].value, 'Not connected');
  assertFailure(await world.fake.widgetAction('lights_overview', 'all_on', {}, { settings }));
});

test('widget: one light, or a device no longer in the gateway, never every light', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  const settings = { device: world.gladys.externalIds('light', RGBW[0]).device };
  const tap = await world.fake.widgetAction('lights_overview', 'all_off', {}, { settings });
  assert.equal((tap.data.message ?? tap.data).en, '1 light switched off');
  assert.equal(world.gateway.light(RGBW[1]).on, true);
  const gone = { device: world.gladys.externalIds('group', '9').device };
  const ack = await world.fake.widgetGet('lights_overview', { settings: gone, language: 'en' });
  assert.deepEqual(validateWidgetContent(ack.data.content), []);
  assert.match(ack.data.content.components[1].text, /no longer in the gateway/);
  assertFailure(
    await world.fake.widgetAction('lights_overview', 'all_off', {}, { settings: gone }),
  );
  assert.equal(world.gateway.light(RGBW[1]).on, true);
});

test('widget: no gateway configured', async (t) => {
  const world = await createWorld({ config: { host: '' } });
  t.after(() => world.stop());
  const ack = await world.fake.widgetGet('lights_overview', { settings: {}, language: 'es' });
  assert.deepEqual(validateWidgetContent(ack.data.content), []);
  assert.match(ack.data.content.components[1].text, /Introduzca la dirección/);
  assertFailure(await world.fake.widgetAction('lights_overview', 'all_on', {}, { settings: {} }));
});

test('a light switched elsewhere asks Gladys to refresh the widget', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  const before = world.fake.widgetRefreshes.length;
  world.gateway.light(RGBW[0]).on = false;
  await world.bridge.read();
  assert.ok(world.fake.widgetRefreshes.length > before);
});
