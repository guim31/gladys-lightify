// -----------------------------------------------------------------------------
// Conformity with the Gladys core, on every device built from a realistic
// gateway (the captured one, plus a plug, fixed whites, a colour strip, an
// IKEA bulb, an unknown type, an unnamed light and an empty group) — in every
// feature-name language.
//
// The table (test/fixtures/gladys-feature-table.json) is extracted from the
// core code: a category/type couple missing there shows as "undefined" or
// without icon in Gladys, a poll frequency outside its list is a 400 on
// discovery, a feature without min/max is a 422 on "Add to Gladys".
// Do not loosen this test to make it pass: fix the integration.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { capabilities } from '../src/protocol.js';
import { capturedGateway } from './helpers/fakeGateway.js';
import { createWorld } from './helpers/world.js';

const table = JSON.parse(
  await readFile(new URL('./fixtures/gladys-feature-table.json', import.meta.url), 'utf8'),
);

function extra(mac, typeId, name, groups, rgb = [255, 255, 255]) {
  return {
    mac,
    typeId,
    firmware: '01020304',
    reachable: true,
    groups,
    on: false,
    brightness: 50,
    kelvin: 3000,
    rgb,
    name,
    ...capabilities(typeId, rgb),
  };
}

function gateway() {
  const { lights, groups } = capturedGateway();
  return {
    lights: [
      ...lights,
      extra('8418260000b00001', 16, 'Plug', [4]),
      extra('8418260000b00002', 4, 'Hall', [4]),
      extra('8418260000b00003', 1, 'Cellar', []),
      extra('8418260000b00004', 8, 'Strip', [5]),
      extra('8418260000b00005', 128, 'IKEA bulb', [5]),
      extra('8418260000b00008', 10, 'Colour bulb', [5]),
      extra('8418260000b00006', 99, 'Unknown', [], [1, 0, 0]),
      extra('8418260000b00007', 2, '', []),
    ],
    groups: [
      ...groups,
      { number: 4, name: 'Hall' },
      { number: 5, name: 'Mixed' },
      { number: 6, name: 'Empty' },
      { number: 7, name: '' },
    ],
  };
}

const scenarios = [
  { label: 'default configuration (French names)', config: { language: undefined } },
  { label: 'English names', config: { language: 'en' } },
  { label: 'German names', config: { language: 'de' } },
  { label: 'Spanish names', config: { language: 'es' } },
];

for (const scenario of scenarios) {
  test(`every published device follows the Gladys rules (${scenario.label})`, async (t) => {
    const world = await createWorld({ gateway: gateway(), config: scenario.config });
    t.after(() => world.stop());
    const devices = world.fake.discoveredDevices;
    assert.equal(devices.length, 21, 'fourteen lights, seven groups');

    const deviceIds = new Set();
    const deviceNames = new Set();
    for (const device of devices) {
      const where = `${device.name}`;
      assert.ok(device.name.trim(), 'a device without name');
      assert.ok(!deviceIds.has(device.external_id), `${where}: duplicate device external_id`);
      deviceIds.add(device.external_id);
      assert.ok(!deviceNames.has(device.name), `${where}: duplicate device name`);
      deviceNames.add(device.name);

      // should_poll: true if and only if poll_frequency is provided, in ms.
      if (device.poll_frequency === undefined) {
        assert.notEqual(device.should_poll, true, `${where}: should_poll without poll_frequency`);
      } else {
        assert.equal(device.should_poll, true, `${where}: poll_frequency without should_poll`);
        assert.ok(
          table.poll_frequencies_ms.includes(device.poll_frequency),
          `${where}: poll_frequency ${device.poll_frequency} is not one of ${table.poll_frequencies_ms}`,
        );
      }

      assert.ok(device.features.length > 0, `${where}: no feature`);
      const externalIds = new Set();
      const names = new Set();
      for (const feature of device.features) {
        const at = `${where} / ${feature.name}`;
        const pair = table.pairs[`${feature.category}/${feature.type}`];
        assert.ok(pair, `${at}: ${feature.category}/${feature.type} is not a couple Gladys knows`);
        assert.ok(
          pair.label_en && pair.label_fr && pair.icon,
          `${at}: couple without label or icon`,
        );

        assert.equal(typeof feature.min, 'number', `${at}: min must be a number`);
        assert.equal(typeof feature.max, 'number', `${at}: max must be a number`);
        assert.ok(
          Number.isFinite(feature.min) && Number.isFinite(feature.max),
          `${at}: finite min/max`,
        );
        assert.ok(feature.min <= feature.max, `${at}: min > max`);
        assert.equal(typeof feature.read_only, 'boolean', `${at}: read_only must be a boolean`);
        assert.equal(
          typeof feature.has_feedback,
          'boolean',
          `${at}: has_feedback must be a boolean`,
        );
        if (feature.unit !== undefined) {
          assert.ok(table.units.includes(feature.unit), `${at}: unknown unit ${feature.unit}`);
        }
        if (feature.type === 'temperature') {
          assert.equal(feature.unit, 'kelvin', `${at}: a temperature in kelvin`);
          assert.ok(feature.min >= 1000 && feature.max <= 10000, `${at}: kelvin bounds`);
        }

        assert.ok(!externalIds.has(feature.external_id), `${at}: duplicate external_id`);
        externalIds.add(feature.external_id);
        assert.ok(!names.has(feature.name), `${at}: duplicate feature name on the device`);
        names.add(feature.name);
      }
    }
  });
}

test('a plug is a switch; a fixed white has no temperature; an empty group dims', async (t) => {
  const world = await createWorld({ gateway: gateway() });
  t.after(() => world.stop());
  const byName = (name) => world.fake.discoveredDevices.find((d) => d.name === name);
  const types = (name) => byName(name).features.map((f) => `${f.category}/${f.type}`);
  assert.deepEqual(types('Plug'), ['switch/binary']);
  assert.deepEqual(types('Hall'), ['light/binary', 'light/brightness']);
  assert.deepEqual(types('Strip'), ['light/binary', 'light/brightness', 'light/color']);
  assert.deepEqual(types('Empty (group)'), ['light/binary', 'light/brightness']);
  assert.deepEqual(types('Lightify group 7'), ['light/binary', 'light/brightness']);
  assert.deepEqual(types('Lightify 0007'), [
    'light/binary',
    'light/brightness',
    'light/temperature',
  ]);
  const ikea = byName('IKEA bulb').features.find((f) => f.type === 'temperature');
  assert.deepEqual([ikea.min, ikea.max], [2200, 4000]);
  // The mixed group: the widest temperature range of its lights.
  const mixed = byName('Mixed (group)').features.find((f) => f.type === 'temperature');
  assert.deepEqual([mixed.min, mixed.max], [1900, 6500]);
});
