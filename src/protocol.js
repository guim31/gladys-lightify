// -----------------------------------------------------------------------------
// The binary protocol of the Osram Lightify gateway (TCP port 4000), as used
// by Home Assistant's `osramlightify` (python-lightify, Apache-2.0) and by
// node-lightify (MIT), whose captures of a real gateway are the fixtures of
// the tests.
//
// Every message, both ways, is little-endian:
//
//   length (2, bytes that follow) | flag (1) | command (1) | request id (4) | body
//
// The flag is 0x00 for a light (the body starts with its 8-byte address),
// 0x02 for a group (8 bytes: the group number, then zeros); the lists are
// asked with 0x00, as in the captures of a real gateway. The gateway echoes the command and the request id; the body of
// its answer starts with a status byte (0 = success), then a 2-byte count of
// records.
// -----------------------------------------------------------------------------

export const PORT = 4000;

export const FLAG = { LIGHT: 0x00, GROUP: 0x02 };

export const COMMAND = {
  ALL_LIGHTS: 0x13,
  GROUPS: 0x1e,
  LUMINANCE: 0x31,
  ON_OFF: 0x32,
  TEMPERATURE: 0x33,
  COLOUR: 0x36,
};

const HEADER = 8; // length, flag, command, request id
const LIGHT_RECORD = 50;
const GROUP_RECORD = 18;
const MAX_MESSAGE = 16384; // 50 lights take 2.5 kB; anything larger is garbage

// Device types reported by the gateway (python-lightify's table). Sensors and
// wall switches are listed so they can be told apart and left out.
export const KIND = {
  PLUG: 'plug',
  WHITE: 'white', // dimmable, fixed white
  TUNABLE: 'tunable', // dimmable, tunable white
  RGB: 'rgb', // dimmable, colour
  RGBW: 'rgbw', // dimmable, colour and tunable white
  OTHER: 'other', // sensor or switch: not a light
};

const TYPES = {
  1: { kind: KIND.WHITE },
  2: { kind: KIND.TUNABLE, minKelvin: 2700, maxKelvin: 6500 },
  4: { kind: KIND.WHITE },
  8: { kind: KIND.RGB },
  10: { kind: KIND.RGBW, minKelvin: 1900, maxKelvin: 6500 },
  16: { kind: KIND.PLUG },
  31: { kind: KIND.OTHER },
  32: { kind: KIND.OTHER },
  64: { kind: KIND.OTHER },
  65: { kind: KIND.OTHER },
  66: { kind: KIND.OTHER },
  67: { kind: KIND.OTHER },
  68: { kind: KIND.OTHER },
  128: { kind: KIND.TUNABLE, minKelvin: 2200, maxKelvin: 4000 },
};

/**
 * What a device type can do. An unknown type is guessed as python-lightify
 * does: a tunable white when its colour reads (1, 0, 0), else a colour light.
 */
export function capabilities(typeId, rgb = [255, 255, 255]) {
  const known = TYPES[typeId];
  const type =
    known ??
    (rgb[0] === 1 && rgb[1] === 0 && rgb[2] === 0 ? TYPES[2] : { ...TYPES[10], guessed: true });
  const { kind } = type;
  return {
    kind,
    known: Boolean(known),
    dimmable: [KIND.WHITE, KIND.TUNABLE, KIND.RGB, KIND.RGBW].includes(kind),
    colour: kind === KIND.RGB || kind === KIND.RGBW,
    temperature: kind === KIND.TUNABLE || kind === KIND.RGBW,
    minKelvin: type.minKelvin ?? 0,
    maxKelvin: type.maxKelvin ?? 0,
  };
}

/** The address of a light as written on the wire (8 bytes, little-endian). */
export function macToAddress(mac) {
  if (!/^[0-9a-f]{16}$/.test(mac)) {
    throw new Error(`invalid Lightify address ${mac}`);
  }
  return Buffer.from(mac, 'hex').reverse();
}

/** The address of a light as people read it (the Zigbee MAC, 84:18:26... for Osram). */
export function addressToMac(buffer) {
  return Buffer.from(buffer).reverse().toString('hex');
}

function groupAddress(group) {
  const address = Buffer.alloc(8);
  address.writeUInt16LE(group, 0);
  return address;
}

/** One message to the gateway. */
export function encode({ flag = FLAG.GROUP, command, requestId, body = Buffer.alloc(0) }) {
  const message = Buffer.alloc(HEADER + body.length);
  message.writeUInt16LE(message.length - 2, 0);
  message.writeUInt8(flag, 2);
  message.writeUInt8(command, 3);
  message.writeUInt32LE(requestId >>> 0, 4);
  body.copy(message, HEADER);
  return message;
}

/** The target of a command: `{ light: mac }` or `{ group: number }`. */
function target({ light, group }) {
  return light !== undefined
    ? { flag: FLAG.LIGHT, address: macToAddress(light) }
    : { flag: FLAG.GROUP, address: groupAddress(group) };
}

const tenths = (seconds) => Math.max(0, Math.min(65535, Math.round((seconds ?? 0) * 10)));

/** The requests, without their request id (the client numbers them). */
export const request = {
  allLights: () => ({ flag: FLAG.LIGHT, command: COMMAND.ALL_LIGHTS, body: Buffer.from([1]) }),
  groups: () => ({ flag: FLAG.LIGHT, command: COMMAND.GROUPS, body: Buffer.from([0]) }),
  onOff(to, on) {
    const { flag, address } = target(to);
    return {
      flag,
      command: COMMAND.ON_OFF,
      body: Buffer.concat([address, Buffer.from([on ? 1 : 0])]),
    };
  },
  /** Brightness 1-100 %, transition in seconds. */
  luminance(to, percent, seconds = 0) {
    const { flag, address } = target(to);
    const data = Buffer.alloc(3);
    data.writeUInt8(Math.max(0, Math.min(100, Math.round(percent))), 0);
    data.writeUInt16LE(tenths(seconds), 1);
    return { flag, command: COMMAND.LUMINANCE, body: Buffer.concat([address, data]) };
  },
  /** White temperature in kelvin, transition in seconds. */
  temperature(to, kelvin, seconds = 0) {
    const { flag, address } = target(to);
    const data = Buffer.alloc(4);
    data.writeUInt16LE(Math.round(kelvin), 0);
    data.writeUInt16LE(tenths(seconds), 2);
    return { flag, command: COMMAND.TEMPERATURE, body: Buffer.concat([address, data]) };
  },
  /** Colour as 0xRRGGBB, transition in seconds. */
  colour(to, rgb, seconds = 0) {
    const { flag, address } = target(to);
    const data = Buffer.alloc(6);
    data.writeUInt8((rgb >> 16) & 0xff, 0);
    data.writeUInt8((rgb >> 8) & 0xff, 1);
    data.writeUInt8(rgb & 0xff, 2);
    data.writeUInt8(0xff, 3); // alpha, always 255 (python-lightify)
    data.writeUInt16LE(tenths(seconds), 4);
    return { flag, command: COMMAND.COLOUR, body: Buffer.concat([address, data]) };
  },
};

/** Cuts the TCP stream into messages, whatever the chunks. */
export class MessageParser {
  constructor() {
    this.buffer = Buffer.alloc(0);
  }

  reset() {
    this.buffer = Buffer.alloc(0);
  }

  /** @returns {Buffer[]} the complete messages, length prefix included */
  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const messages = [];
    while (this.buffer.length >= 2) {
      const length = this.buffer.readUInt16LE(0) + 2;
      if (length < HEADER + 1 || length > MAX_MESSAGE) {
        throw new Error(`invalid message length ${length - 2}`);
      }
      if (this.buffer.length < length) {
        break;
      }
      messages.push(this.buffer.subarray(0, length));
      this.buffer = this.buffer.subarray(length);
    }
    return messages;
  }
}

/** The header of an answer and its body. */
export function decode(message) {
  if (message.length < HEADER + 1) {
    throw new Error('message too short');
  }
  return {
    flag: message.readUInt8(2),
    command: message.readUInt8(3),
    requestId: message.readUInt32LE(4),
    status: message.readUInt8(HEADER),
    body: message.subarray(HEADER + 1),
  };
}

const text = (buffer) => {
  const end = buffer.indexOf(0);
  return buffer
    .subarray(0, end === -1 ? buffer.length : end)
    .toString('utf8')
    .trim();
};

function records(body, size) {
  if (body.length < 2) {
    throw new Error('answer without a record count');
  }
  const count = body.readUInt16LE(0);
  if (body.length < 2 + count * size) {
    throw new Error(`answer too short for ${count} records`);
  }
  return Array.from({ length: count }, (_, index) =>
    body.subarray(2 + index * size, 2 + (index + 1) * size),
  );
}

/** Group numbers 1-16 from the bit mask of a light (bit 0 = group 1). */
export function groupsOfMask(mask) {
  const groups = [];
  for (let bit = 0; bit < 16; bit += 1) {
    if (mask & (1 << bit)) {
      groups.push(bit + 1);
    }
  }
  return groups;
}

/** The body of an "all lights" answer. */
export function parseLights(body) {
  return records(body, LIGHT_RECORD).map((record) => {
    const typeId = record.readUInt8(10);
    const rgb = [record.readUInt8(22), record.readUInt8(23), record.readUInt8(24)];
    const firmware = record.readUInt32BE(11).toString(16).toUpperCase().padStart(8, '0');
    return {
      shortAddress: record.readUInt16LE(0),
      mac: addressToMac(record.subarray(2, 10)),
      typeId,
      firmware,
      reachable: record.readUInt8(15) !== 0,
      groups: groupsOfMask(record.readUInt16LE(16)),
      on: record.readUInt8(18) !== 0,
      brightness: record.readUInt8(19),
      kelvin: record.readUInt16LE(20),
      rgb,
      alpha: record.readUInt8(25),
      name: text(record.subarray(26, 42)),
      lastSeen: record.readUInt32LE(42),
      ...capabilities(typeId, rgb),
    };
  });
}

/** The body of a "groups" answer. */
export function parseGroups(body) {
  return records(body, GROUP_RECORD).map((record) => ({
    number: record.readUInt16LE(0),
    name: text(record.subarray(2, 18)),
  }));
}

// --- Answers, for the fake gateway of the tests -----------------------------------

/** An answer to `requestId` (the fake gateway builds what the real one sends). */
export function encodeAnswer({ flag = 1, command, requestId, status = 0, body = Buffer.alloc(0) }) {
  const message = Buffer.alloc(HEADER + 1 + body.length);
  message.writeUInt16LE(message.length - 2, 0);
  message.writeUInt8(flag, 2);
  message.writeUInt8(command, 3);
  message.writeUInt32LE(requestId >>> 0, 4);
  message.writeUInt8(status, HEADER);
  body.copy(message, HEADER + 1);
  return message;
}

function counted(items) {
  const count = Buffer.alloc(2);
  count.writeUInt16LE(items.length, 0);
  return Buffer.concat([count, ...items]);
}

function fixedText(value, size) {
  const buffer = Buffer.alloc(size);
  buffer.write(value, 0, size, 'utf8');
  return buffer;
}

/** The body of an "all lights" answer, from light objects (the inverse of parseLights). */
export function encodeLights(lights) {
  return counted(
    lights.map((light) => {
      const record = Buffer.alloc(LIGHT_RECORD);
      record.writeUInt16LE(light.shortAddress ?? 0, 0);
      macToAddress(light.mac).copy(record, 2);
      record.writeUInt8(light.typeId, 10);
      record.writeUInt32BE(parseInt(light.firmware ?? '0', 16), 11);
      record.writeUInt8(light.reachable ? (light.online ?? 2) : 0, 15);
      record.writeUInt16LE(
        (light.groups ?? []).reduce((mask, group) => mask | (1 << (group - 1)), 0),
        16,
      );
      record.writeUInt8(light.on ? 1 : 0, 18);
      record.writeUInt8(light.brightness, 19);
      record.writeUInt16LE(light.kelvin, 20);
      record.writeUInt8(light.rgb[0], 22);
      record.writeUInt8(light.rgb[1], 23);
      record.writeUInt8(light.rgb[2], 24);
      record.writeUInt8(light.alpha ?? 255, 25);
      fixedText(light.name, 16).copy(record, 26);
      record.writeUInt32LE(light.lastSeen ?? 0, 42);
      return record;
    }),
  );
}

/** The body of a "groups" answer. */
export function encodeGroups(groups) {
  return counted(
    groups.map((group) => {
      const record = Buffer.alloc(GROUP_RECORD);
      record.writeUInt16LE(group.number, 0);
      fixedText(group.name, 16).copy(record, 2);
      return record;
    }),
  );
}
