// -----------------------------------------------------------------------------
// The protocol against the answers of a real gateway (captured by
// node-lightify, MAC addresses replaced): what is read from them, and the
// fake gateway's encoder rebuilding them byte for byte.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KIND,
  MessageParser,
  capabilities,
  decode,
  encode,
  encodeGroups,
  encodeLights,
  groupsOfMask,
  parseGroups,
  parseLights,
  request,
} from '../src/protocol.js';
import { FRAMES, capturedBody } from './helpers/fakeGateway.js';

const hex = (name, side) => Buffer.from(FRAMES[name][side], 'hex');

test('the "all lights" answer of a real gateway: nine devices, six of them lights', () => {
  const answer = decode(hex('all_lights', 'response'));
  assert.deepEqual([answer.flag, answer.command, answer.requestId, answer.status], [1, 0x13, 1, 0]);
  const lights = parseLights(answer.body);
  assert.equal(lights.length, 9);
  const [first] = lights;
  assert.equal(first.mac, '8418260000a00010');
  assert.equal(first.name, 'A19 TW 60 01');
  assert.equal(first.typeId, 10);
  assert.equal(first.kind, KIND.RGBW);
  assert.equal(first.firmware, '01020492');
  assert.deepEqual(first.groups, [1]);
  assert.equal(first.reachable, true);
  assert.equal(first.on, true);
  assert.equal(first.brightness, 100);
  assert.equal(first.kelvin, 2700);
  assert.deepEqual(first.rgb, [255, 255, 255]);
  assert.deepEqual(
    lights.map((light) => light.kind),
    ['rgbw', 'rgbw', 'other', 'tunable', 'tunable', 'other', 'tunable', 'tunable', 'other'],
  );
  assert.deepEqual(
    lights.filter((light) => light.kind === KIND.OTHER).map((light) => light.typeId),
    [64, 64, 64],
  );
});

test('the "groups" answer of a real gateway', () => {
  const answer = decode(hex('groups', 'response'));
  assert.deepEqual(parseGroups(answer.body), [
    { number: 1, name: 'Dining Room' },
    { number: 2, name: 'Kitchen' },
    { number: 3, name: 'Living Room' },
  ]);
});

test('the fake gateway rebuilds the real answers byte for byte', () => {
  assert.deepEqual(
    encodeLights(parseLights(capturedBody('all_lights'))),
    capturedBody('all_lights'),
  );
  assert.deepEqual(encodeGroups(parseGroups(capturedBody('groups'))), capturedBody('groups'));
});

test('the requests are the ones a real gateway answered', () => {
  const mac = '8418260000a00010';
  const id = { requestId: 1 };
  assert.deepEqual(encode({ ...request.allLights(), ...id }), hex('all_lights', 'request'));
  assert.deepEqual(encode({ ...request.groups(), ...id }), hex('groups', 'request'));
  assert.deepEqual(
    encode({ ...request.onOff({ light: mac }, true), ...id }),
    hex('onoff', 'request'),
  );
  // 50 % over 1 s; 2700 K over 1 s (the transition counts tenths of a second).
  assert.deepEqual(
    encode({ ...request.luminance({ light: mac }, 50, 1), ...id }),
    hex('luminance', 'request'),
  );
  assert.deepEqual(
    encode({ ...request.temperature({ light: mac }, 2700, 1), ...id }),
    hex('temperature', 'request'),
  );
  // The command answers: success, one record for the light.
  for (const name of ['onoff', 'luminance', 'temperature']) {
    const answer = decode(hex(name, 'response'));
    assert.equal(answer.status, 0);
    assert.equal(answer.body.readUInt16LE(0), 1);
  }
});

test('group and colour commands', () => {
  const group = encode({ ...request.onOff({ group: 3 }, false), requestId: 7 });
  assert.equal(group.toString('hex'), '0f000232070000000300000000000000' + '00');
  const colour = encode({ ...request.colour({ group: 1 }, 0xff8000, 0.5), requestId: 2 });
  assert.deepEqual([...colour.subarray(16)], [0xff, 0x80, 0x00, 0xff, 5, 0]);
});

test('the parser cuts a stream whatever the chunks, and refuses garbage', () => {
  const parser = new MessageParser();
  const stream = Buffer.concat([hex('groups', 'response'), hex('onoff', 'response')]);
  const messages = [];
  for (const byte of stream) {
    messages.push(...parser.push(Buffer.from([byte])));
  }
  assert.equal(messages.length, 2);
  assert.deepEqual(messages[0], hex('groups', 'response'));
  assert.throws(() => new MessageParser().push(Buffer.from([0xff, 0xff, 0, 0])));
  assert.throws(() => parseLights(Buffer.from([5, 0, 1, 2])), /too short/);
});

test('group masks and device types', () => {
  assert.deepEqual(groupsOfMask(0b1000000000000101), [1, 3, 16]);
  assert.equal(capabilities(16).kind, KIND.PLUG);
  assert.equal(capabilities(16).dimmable, false);
  assert.deepEqual(
    [capabilities(2).minKelvin, capabilities(2).maxKelvin, capabilities(10).minKelvin],
    [2700, 6500, 1900],
  );
  assert.equal(capabilities(128).maxKelvin, 4000);
  // Unknown types, guessed as python-lightify does.
  assert.equal(capabilities(99, [1, 0, 0]).kind, KIND.TUNABLE);
  assert.equal(capabilities(99, [10, 20, 30]).kind, KIND.RGBW);
  assert.equal(capabilities(99).known, false);
});
