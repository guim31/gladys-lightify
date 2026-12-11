// -----------------------------------------------------------------------------
// The TCP link to the Lightify gateway. The gateway only answers: it never
// pushes a change. One connection, opened when a request needs it and kept
// open; one request at a time (the gateway is slow and mixes up overlapping
// requests, python-lightify locks the same way), each with its timeout. A
// failure closes the connection: the next request opens a new one.
// -----------------------------------------------------------------------------

import net from 'node:net';
import { MessageParser, decode, encode } from './protocol.js';

export const DEFAULT_CLIENT_TIMINGS = {
  connectTimeoutMs: 5000,
  answerTimeoutMs: 10000, // python-lightify's GATEWAY_TIMEOUT_SECONDS
};

const MAX_QUEUE = 100;

export class GatewayError extends Error {
  /**
   * @param {string} message
   * @param {'unreachable' | 'timeout' | 'refused' | 'busy' | 'closed'} reason
   */
  constructor(message, reason) {
    super(message);
    this.reason = reason;
  }
}

export class LightifyClient {
  /**
   * @param {object} options
   * @param {string} options.host
   * @param {number} options.port
   * @param {Function} [options.connect] net.connect, replaceable in tests
   * @param {object} [options.timings]
   */
  constructor({ host, port, connect = net.connect, timings = {} }) {
    this.host = host;
    this.port = port;
    this.connectFn = connect;
    this.timings = { ...DEFAULT_CLIENT_TIMINGS, ...timings };
    this.socket = null;
    this.opening = null;
    this.parser = new MessageParser();
    this.queue = [];
    this.current = null;
    this.requestId = 0;
    this.closed = false;
  }

  /**
   * Sends one request ({ flag, command, body }) and resolves with the decoded
   * answer. Rejects with a GatewayError.
   */
  request(message) {
    if (this.closed) {
      return Promise.reject(new GatewayError('client closed', 'closed'));
    }
    if (this.queue.length >= MAX_QUEUE) {
      return Promise.reject(new GatewayError('too many requests waiting', 'busy'));
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ message, resolve, reject });
      this.next();
    });
  }

  async next() {
    if (this.current || this.queue.length === 0 || this.closed) {
      return;
    }
    const item = this.queue.shift();
    this.current = item;
    try {
      const socket = await this.open();
      if (this.closed || this.current !== item) {
        return; // closed while connecting: the request already failed
      }
      this.requestId = (this.requestId + 1) >>> 0 || 1;
      item.requestId = this.requestId;
      item.command = item.message.command;
      item.timer = setTimeout(() => {
        this.fail(
          new GatewayError(`no answer from ${this.host}:${this.port} within the delay`, 'timeout'),
        );
      }, this.timings.answerTimeoutMs);
      item.timer.unref?.();
      socket.write(encode({ ...item.message, requestId: this.requestId }));
    } catch (error) {
      this.finish(item, error);
    }
  }

  open() {
    if (this.socket) {
      return Promise.resolve(this.socket);
    }
    if (this.opening) {
      return this.opening;
    }
    this.opening = new Promise((resolve, reject) => {
      const socket = this.connectFn({ host: this.host, port: this.port });
      socket.setNoDelay?.(true);
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new GatewayError(`no answer from ${this.host}:${this.port}`, 'unreachable'));
      }, this.timings.connectTimeoutMs);
      timer.unref?.();
      socket.once('connect', () => {
        clearTimeout(timer);
        if (this.closed) {
          socket.destroy();
          reject(new GatewayError('client closed', 'closed'));
          return;
        }
        // Notices a gateway that restarted without closing the connection.
        socket.setKeepAlive?.(true, 30000);
        this.parser.reset();
        this.socket = socket;
        resolve(socket);
      });
      socket.on('data', (chunk) => this.onData(socket, chunk));
      socket.on('error', (error) => {
        clearTimeout(timer);
        if (socket === this.socket) {
          this.fail(new GatewayError(error.message, 'closed'));
        } else {
          reject(new GatewayError(error.code ?? error.message, 'unreachable'));
        }
      });
      socket.on('close', () => {
        clearTimeout(timer);
        if (socket === this.socket) {
          this.fail(new GatewayError('connection closed by the gateway', 'closed'));
        } else {
          reject(new GatewayError('connection closed by the gateway', 'unreachable'));
        }
      });
    }).finally(() => {
      this.opening = null;
    });
    return this.opening;
  }

  onData(socket, chunk) {
    if (socket !== this.socket) {
      return;
    }
    let messages;
    try {
      messages = this.parser.push(chunk);
    } catch (error) {
      this.fail(new GatewayError(`unreadable answer: ${error.message}`, 'closed'));
      return;
    }
    for (const message of messages) {
      let answer;
      try {
        answer = decode(message);
      } catch (error) {
        this.fail(new GatewayError(`unreadable answer: ${error.message}`, 'closed'));
        return;
      }
      const item = this.current;
      // A late answer to a request that timed out: not ours.
      if (!item || answer.requestId !== item.requestId || answer.command !== item.command) {
        continue;
      }
      if (answer.status !== 0) {
        this.finish(
          item,
          new GatewayError(`the gateway refused the request (status ${answer.status})`, 'refused'),
        );
      } else {
        this.finish(item, null, answer);
      }
    }
  }

  finish(item, error, answer) {
    clearTimeout(item.timer);
    if (this.current === item) {
      this.current = null;
    }
    if (error) {
      item.reject(error);
    } else {
      item.resolve(answer);
    }
    this.next();
  }

  /** The link is broken: the current request fails, the next ones reconnect. */
  fail(error) {
    const socket = this.socket;
    this.socket = null;
    socket?.destroy();
    if (this.current) {
      this.finish(this.current, error);
    }
  }

  close() {
    this.closed = true;
    const error = new GatewayError('client closed', 'closed');
    for (const item of this.queue) {
      item.reject(error);
    }
    this.queue = [];
    if (this.current) {
      clearTimeout(this.current.timer);
      this.current.reject(error);
      this.current = null;
    }
    const socket = this.socket;
    this.socket = null;
    socket?.destroy();
  }
}
