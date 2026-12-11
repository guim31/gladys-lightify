// -----------------------------------------------------------------------------
// What the container writes at the default level (info): the life of the
// gateway connection, lights lost and found, the user's commands, never one
// line per read or state, a repeated failure once.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RGBW } from './helpers/fakeGateway.js';
import { createWorld, lightFeature } from './helpers/world.js';

/** Everything written on stdout and stderr while `fn` runs, at `level`. */
async function capture(t, fn, level = 'info') {
  const lines = [];
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  // Only the log lines (they start with their timestamp): the test runner
  // reports through stdout too.
  const original = { stdout: process.stdout.write, stderr: process.stderr.write };
  const writer = (stream) =>
    function write(chunk, ...rest) {
      if (/^\[\d{4}-/.test(String(chunk))) {
        lines.push(...String(chunk).split('\n').filter(Boolean));
        return true;
      }
      return original[stream].call(this, chunk, ...rest);
    };
  const stdout = t.mock.method(process.stdout, 'write', writer('stdout'));
  const stderr = t.mock.method(process.stderr, 'write', writer('stderr'));
  try {
    await fn();
  } finally {
    stdout.mock.restore();
    stderr.mock.restore();
    process.env.LOG_LEVEL = previous;
  }
  return lines;
}

test('logs: the start says it, then reads and changed states write nothing at info', async (t) => {
  let world;
  const start = await capture(t, async () => {
    world = await createWorld({ created: true });
  });
  t.after(() => world.stop());
  assert.ok(
    start.some((line) => /Connected to the Lightify gateway/.test(line)),
    start.join('\n'),
  );
  const lines = await capture(t, async () => {
    world.gateway.light(RGBW[0]).on = false;
    world.gateway.light(RGBW[1]).brightness = 20;
    for (let i = 0; i < 5; i += 1) {
      await world.bridge.read();
    }
  });
  assert.deepEqual(lines, []);
});

test('logs: a gateway that stays down writes one line, and one when it is back', async (t) => {
  let world;
  const lines = await capture(t, async () => {
    world = await createWorld();
    world.gateway.answers = false;
    for (let i = 0; i < 4; i += 1) {
      await world.bridge.read();
    }
    world.gateway.answers = true;
    await world.bridge.read();
  });
  t.after(() => world.stop());
  assert.equal(
    lines.filter((line) => /lost|does not answer/.test(line)).length,
    1,
    lines.join('\n'),
  );
  assert.equal(lines.filter((line) => /answers again/.test(line)).length, 1, lines.join('\n'));
});

test('logs: a command from Gladys is one line, without secret', async (t) => {
  const world = await createWorld({ created: true });
  t.after(() => world.stop());
  const lines = await capture(t, async () => {
    await world.fake.setValue({}, { external_id: lightFeature(world, RGBW[0], 'brightness') }, 50);
  });
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(lines[0], /\[INFO\].*brightness of light 8418260000a00010 → 50/);
});
