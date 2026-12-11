// -----------------------------------------------------------------------------
// Consistency checks between `gladys-assistant-integration.json` and the code.
// The manifest is validated by the store indexer, but nothing there can know
// which handlers the code actually registers — these tests keep both in sync.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TRIGGERS, WIDGET_KEY } from '../src/bridge.js';
import { DEFAULT_CONFIG, INTERVALS, LANGUAGES, TRANSITIONS } from '../src/config.js';
import { KELVIN_RANGE, MAX_FADE, SCENE_ACTIONS } from '../src/scenes.js';
import { WIDGETS } from '../src/widgets.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

const keysOf = (list) => (list ?? []).map((entry) => entry.key);

test('identity: name, image, cover, local transport, lighting', () => {
  assert.equal(manifest.name, 'Osram Lightify');
  assert.equal(manifest.type, 'device');
  assert.match(manifest.docker_image, /^ghcr\.io\/guim31\/gladys-lightify:/);
  assert.equal(
    manifest.cover_image,
    'https://raw.githubusercontent.com/guim31/gladys-lightify/main/cover.png',
  );
  assert.deepEqual(manifest.transports, ['local']);
  assert.deepEqual(manifest.categories, ['lighting']);
});

test('version: package.json, manifest and image tag agree', () => {
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.docker_image.split(':').pop(), pkg.version);
});

test('Gladys 5.1.0 at least: widgets, triggers and scene actions', () => {
  assert.equal(manifest.gladys_version, '>=5.1.0');
});

test('the configuration fields are the defaults of the code', () => {
  const fields = Object.fromEntries(
    manifest.config_schema.filter((f) => f.type !== 'section').map((f) => [f.key, f]),
  );
  assert.deepEqual(Object.keys(fields).sort(), Object.keys(DEFAULT_CONFIG).sort());
  for (const [key, field] of Object.entries(fields)) {
    if (field.default !== undefined) {
      assert.deepEqual(field.default, DEFAULT_CONFIG[key], key);
    }
  }
  assert.deepEqual(
    fields.interval.options.map((o) => o.value),
    INTERVALS,
  );
  assert.deepEqual(
    fields.transition.options.map((o) => o.value),
    TRANSITIONS,
  );
  assert.deepEqual(
    fields.language.options.map((o) => o.value),
    LANGUAGES,
  );
});

test('the action has a handler and never requires a field', () => {
  assert.deepEqual(keysOf(manifest.actions), ['check']);
  for (const action of manifest.actions) {
    for (const field of action.fields ?? []) {
      assert.notEqual(field.required, true, `${action.key}.${field.key}`);
    }
  }
});

test('the triggers are the ones the bridge fires, with their filters and variables', () => {
  assert.deepEqual(keysOf(manifest.scene_triggers), [TRIGGERS.UNREACHABLE, TRIGGERS.REACHABLE]);
  for (const trigger of manifest.scene_triggers) {
    assert.deepEqual(keysOf(trigger.fields), ['device']);
    assert.deepEqual(keysOf(trigger.variables), ['name']);
  }
});

test('the scene action and the widget have their handlers', () => {
  assert.deepEqual(keysOf(manifest.scene_actions), Object.keys(SCENE_ACTIONS));
  assert.deepEqual(keysOf(manifest.widgets), Object.keys(WIDGETS));
  assert.deepEqual(keysOf(manifest.widgets), [WIDGET_KEY]);
  const fields = Object.fromEntries(manifest.scene_actions[0].fields.map((f) => [f.key, f]));
  assert.equal(fields.fade.max, MAX_FADE);
  assert.deepEqual([fields.temperature.min, fields.temperature.max], KELVIN_RANGE);
  assert.deepEqual([fields.brightness.min, fields.brightness.max], [0, 100]);
  for (const widget of manifest.widgets) {
    assert.ok(widget.label.en.length <= 30);
    // Every optional block of the widget can be hidden.
    for (const key of ['show_lights', 'show_buttons']) {
      assert.ok(
        widget.settings.some((s) => s.key === key && s.type === 'boolean'),
        key,
      );
    }
  }
});
