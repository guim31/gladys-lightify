// -----------------------------------------------------------------------------
// A fake Lightify gateway on 127.0.0.1. Its lights and groups start as the
// ones of a real gateway (test/fixtures/lightify/gateway-frames.json, captured
// by node-lightify) and its answers are built by src/protocol.js, which the
// protocol tests check byte for byte against those captures. It applies the
// commands it receives, as the real gateway does, and can stay silent, refuse
// or cut the connection.
// -----------------------------------------------------------------------------

import net from 'node:net';
import { readFileSync } from 'node:fs';
import {
  COMMAND,
  FLAG,
  MessageParser,
  addressToMac,
  encodeAnswer,
  encodeGroups,
  encodeLights,
  parseGroups,
  parseLights,
} from '../../src/protocol.js';

export const FRAMES = JSON.parse(
  readFileSync(new URL('../fixtures/lightify/gateway-frames.json', import.meta.url), 'utf8'),
);

/** The body of a captured answer (after the status byte). */
export const capturedBody = (name) => Buffer.from(FRAMES[name].response, 'hex').subarray(9);

/** The lights and groups of the captured gateway, as plain objects. */
export function capturedGateway() {
  return {
    lights: parseLights(capturedBody('all_lights')),
    groups: parseGroups(capturedBody('groups')),
  };
}

/** Requests as the gateway reads them: flag, command, request id, body. */
export function decodeRequest(message) {
  return {
    flag: message.readUInt8(2),
    command: message.readUInt8(3),
    requestId: message.readUInt32LE(4),
    body: message.subarray(8),
  };
}

export class FakeGateway {
  /**
   * @param {object} [options]
   * @param {object[]} [options.lights] lights as parseLights returns them
   * @param {object[]} [options.groups]
   * @param {boolean} [options.answers] false: reads the requests, never answers
   * @param {boolean} [options.chunked] answers cut byte by byte
   */
  constructor({ lights, groups, answers = true, chunked = false } = {}) {
    const captured = capturedGateway();
    this.lights = structuredClone(lights ?? captured.lights);
    this.groups = structuredClone(groups ?? captured.groups);
    this.answers = answers;
    this.chunked = chunked;
    this.refuse = null; // a status to answer the commands with
    this.deviceResult = 0; // the result byte of the light in a command answer
    this.received = [];
    this.clients = new Set();
    this.connections = 0;
    this.server = net.createServer((socket) => this.accept(socket));
  }

  async listen(port = 0) {
    await new Promise((resolve) => this.server.listen(port, '127.0.0.1', resolve));
    this.port = this.server.address().port;
    return this;
  }

  accept(socket) {
    this.connections += 1;
    this.clients.add(socket);
    const parser = new MessageParser();
    socket.on('data', (chunk) => {
      for (const message of parser.push(chunk)) {
        this.handle(socket, decodeRequest(message));
      }
    });
    socket.on('error', () => {});
    socket.on('close', () => this.clients.delete(socket));
  }

  light(mac) {
    return this.lights.find((light) => light.mac === mac);
  }

  /** Which lights a command addresses. */
  targets({ flag, body }) {
    if (flag === FLAG.LIGHT) {
      const light = this.light(addressToMac(body.subarray(0, 8)));
      return light ? [light] : [];
    }
    const group = body.readUInt16LE(0);
    return this.lights.filter((light) => light.groups.includes(group));
  }

  apply(request) {
    const data = request.body.subarray(8);
    for (const light of this.targets(request)) {
      if (!light.reachable) {
        continue;
      }
      switch (request.command) {
        case COMMAND.ON_OFF:
          light.on = data[0] === 1;
          break;
        case COMMAND.LUMINANCE:
          // A brightness of 0 switches off (python-lightify); otherwise on.
          light.on = data[0] > 0;
          if (data[0] > 0) {
            light.brightness = data[0];
          }
          break;
        case COMMAND.TEMPERATURE:
          light.kelvin = data.readUInt16LE(0);
          break;
        case COMMAND.COLOUR:
          light.rgb = [data[0], data[1], data[2]];
          break;
        default:
          break;
      }
    }
  }

  handle(socket, request) {
    this.received.push(request);
    if (!this.answers) {
      return;
    }
    const { command, requestId } = request;
    let body;
    let status = 0;
    if (command === COMMAND.ALL_LIGHTS) {
      body = encodeLights(this.lights);
    } else if (command === COMMAND.GROUPS) {
      body = encodeGroups(this.groups);
    } else {
      if (this.refuse !== null) {
        status = this.refuse;
      } else {
        this.apply(request);
      }
      // One record: the address of the request and a result byte.
      body = Buffer.concat([
        Buffer.from([1, 0]),
        request.body.subarray(0, 8),
        Buffer.from([this.deviceResult]),
      ]);
    }
    const answer = encodeAnswer({ command, requestId, status, body });
    if (!this.chunked) {
      socket.write(answer);
      return;
    }
    for (const byte of answer) {
      socket.write(Buffer.from([byte]));
    }
  }

  /** Commands received (not the reads). */
  commands() {
    return this.received.filter(
      (request) => request.command !== COMMAND.ALL_LIGHTS && request.command !== COMMAND.GROUPS,
    );
  }

  /** Cuts every connection (a gateway reboot). */
  drop() {
    for (const socket of this.clients) {
      socket.destroy();
    }
  }

  async close() {
    this.drop();
    await new Promise((resolve) => this.server.close(resolve));
  }
}

// The captured gateway: two RGBW lights in group 1, two tunable whites in
// group 2, two in group 3, three wall switches.
export const RGBW = ['8418260000a00010', '8418260000a00011'];
export const TUNABLE = ['8418260000a00013', '8418260000a00014'];
