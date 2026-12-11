// -----------------------------------------------------------------------------
// The TCP client: one request at a time, an answer matched to its request,
// failures that close the link and a next request that opens it again.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { GatewayError, LightifyClient } from '../src/client.js';
import { encodeAnswer, parseLights, request } from '../src/protocol.js';
import { FakeGateway } from './helpers/fakeGateway.js';

const TIMINGS = { connectTimeoutMs: 300, answerTimeoutMs: 150 };

async function setup(t, options) {
  const gateway = await new FakeGateway(options).listen();
  const client = new LightifyClient({ host: '127.0.0.1', port: gateway.port, timings: TIMINGS });
  t.after(async () => {
    client.close();
    await gateway.close();
  });
  return { gateway, client };
}

test('requests in a row share one connection, answers arrive cut in pieces', async (t) => {
  const { gateway, client } = await setup(t, { chunked: true });
  const [lights, groups] = await Promise.all([
    client.request(request.allLights()),
    client.request(request.groups()),
  ]);
  assert.equal(parseLights(lights.body).length, 9);
  assert.equal(groups.command, 0x1e);
  assert.equal(gateway.connections, 1);
  assert.deepEqual(
    gateway.received.map((r) => r.requestId),
    [1, 2],
  );
});

test('a silent gateway times out; the next request reconnects', async (t) => {
  const { gateway, client } = await setup(t, { answers: false });
  await assert.rejects(client.request(request.allLights()), { reason: 'timeout' });
  gateway.answers = true;
  const answer = await client.request(request.allLights());
  assert.equal(answer.status, 0);
  assert.equal(gateway.connections, 2);
});

test('a refused command, a dropped connection, nobody listening', async (t) => {
  const { gateway, client } = await setup(t);
  gateway.refuse = 0x15;
  await assert.rejects(client.request(request.onOff({ group: 1 }, true)), {
    reason: 'refused',
  });
  gateway.refuse = null;
  await client.request(request.allLights());
  gateway.drop();
  await new Promise((resolve) => setTimeout(resolve, 20));
  // The next request opens a new connection.
  await client.request(request.allLights());
  assert.equal(gateway.connections, 2);

  const spare = await new FakeGateway().listen();
  const port = spare.port;
  await spare.close();
  const nobody = new LightifyClient({ host: '127.0.0.1', port, timings: TIMINGS });
  t.after(() => nobody.close());
  const error = await nobody.request(request.allLights()).catch((e) => e);
  assert.ok(error instanceof GatewayError);
  assert.equal(error.reason, 'unreachable');
});

test('a late answer to another request is ignored', async (t) => {
  // A gateway that first answers with a wrong request id, then the right one.
  const server = net.createServer((socket) => {
    socket.on('data', (data) => {
      const requestId = data.readUInt32LE(4);
      socket.write(
        encodeAnswer({ command: 0x1e, requestId: requestId + 40, body: Buffer.from([0, 0]) }),
      );
      socket.write(
        encodeAnswer({
          command: 0x1e,
          requestId,
          body: Buffer.from([1, 0, 4, 0, ...Buffer.alloc(16)]),
        }),
      );
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const client = new LightifyClient({
    host: '127.0.0.1',
    port: server.address().port,
    timings: TIMINGS,
  });
  t.after(() => {
    client.close();
    server.close();
  });
  const answer = await client.request(request.groups());
  assert.equal(answer.body.readUInt16LE(0), 1);
  assert.equal(answer.body.readUInt16LE(2), 4);
});

test('a closed client refuses requests and fails those waiting', async (t) => {
  const { client } = await setup(t, { answers: false });
  const waiting = client.request(request.allLights());
  const queued = client.request(request.groups());
  await new Promise((resolve) => setTimeout(resolve, 20));
  client.close();
  await assert.rejects(waiting, { reason: 'closed' });
  await assert.rejects(queued, { reason: 'closed' });
  await assert.rejects(client.request(request.allLights()), { reason: 'closed' });
});

test('a too short answer closes the link instead of crashing', async (t) => {
  const server = net.createServer((socket) => {
    socket.on('data', () => socket.write(Buffer.from([6, 0, 1, 0x13, 1, 0, 0, 0])));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const client = new LightifyClient({
    host: '127.0.0.1',
    port: server.address().port,
    timings: TIMINGS,
  });
  t.after(() => {
    client.close();
    server.close();
  });
  await assert.rejects(client.request(request.allLights()), { reason: 'closed' });
});

test('closed while connecting: the command is never sent', async (t) => {
  const { gateway, client } = await setup(t);
  const pending = client.request(request.onOff({ group: 1 }, false));
  client.close();
  await assert.rejects(pending, { reason: 'closed' });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(gateway.commands().length, 0);
});
