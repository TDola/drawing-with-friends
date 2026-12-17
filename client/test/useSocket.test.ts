/** @jest-environment node */
// T09: tests for useSocket (R2).
//
// Pure parts (resolveSocketTarget, SOCKET_OPTIONS, useSocket control flow)
// run against a fake socket factory. The live tests at the bottom use the
// REAL socket.io-client against a socket.io server on port 0.
//
// Node environment (not jsdom): the composable must work in plain Node —
// no `window`, no `localStorage` — which also exercises the default-deps
// fallback paths.
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createServer } from 'node:http';
import type { io } from 'socket.io-client';
import { Server as IoServer } from 'socket.io';
import {
  resolveSocketTarget,
  SOCKET_OPTIONS,
  useSocket,
  type UseSocketDeps,
} from '../src/composables/useSocket.ts';

describe('resolveSocketTarget (R2, pure)', () => {
  it('served mode connects same-origin, ignoring any host URL', () => {
    expect(resolveSocketTarget('served', null)).toEqual({
      mode: 'served',
      url: undefined,
      ok: true,
    });
    expect(resolveSocketTarget('served', 'http://10.0.0.5:8080')).toEqual({
      mode: 'served',
      url: undefined,
      ok: true,
    });
  });

  it('standalone mode uses the host URL when valid (trimmed)', () => {
    expect(resolveSocketTarget('standalone', '  http://draw.lan:8080  ')).toEqual({
      mode: 'standalone',
      url: 'http://draw.lan:8080',
      ok: true,
    });
    expect(resolveSocketTarget('standalone', 'https://example.com')).toEqual({
      mode: 'standalone',
      url: 'https://example.com',
      ok: true,
    });
  });

  it('standalone mode without a host URL is not connectable', () => {
    expect(resolveSocketTarget('standalone', null)).toEqual({
      mode: 'standalone',
      url: undefined,
      ok: false,
    });
  });

  it.each([
    ['', 'empty string'],
    ['relative/path', 'relative URL'],
    ['ftp://files.example.com', 'non-http(s) protocol'],
    ['not a url at all', 'garbage'],
    ['http://', 'scheme only'],
  ])('standalone mode rejects an invalid host URL: %s', (url) => {
    expect(resolveSocketTarget('standalone', url)).toEqual({
      mode: 'standalone',
      url: undefined,
      ok: false,
    });
  });
});

describe('SOCKET_OPTIONS (R2, pure)', () => {
  it('keeps the lifecycle app-managed', () => {
    expect(SOCKET_OPTIONS).toMatchObject({
      autoConnect: false, // useSocket().connect() opens the wire
      reconnection: false, // re-join policy is explicit (T35, R7)
      forceNew: true, // never silently reuse a socket from a previous session
    });
  });
});

/** Minimal fake socket recording lifecycle calls and replaying events. */
class FakeSocket {
  connected = false;
  active = false;
  connectCalls = 0;
  disconnectCalls = 0;
  private listeners = new Map<string, Array<(...args: unknown[]) => void>>();

  on(event: string, fn: (...args: unknown[]) => void): this {
    const list = this.listeners.get(event) ?? [];
    list.push(fn);
    this.listeners.set(event, list);
    return this;
  }

  off(): this {
    return this;
  }

  connect(): void {
    this.connectCalls += 1;
    this.active = true;
  }

  disconnect(): void {
    this.disconnectCalls += 1;
    this.active = false;
    this.connected = false;
    this.fire('disconnect');
  }

  /** Test helper: complete the handshake. */
  completeConnect(): void {
    this.connected = true;
    this.fire('connect');
  }

  /** Test helper: the connection attempt failed. */
  failConnect(): void {
    this.active = false;
    this.fire('connect_error');
  }

  private fire(event: string): void {
    for (const fn of this.listeners.get(event) ?? []) {
      fn();
    }
  }
}

function makeFakeIo(socket: FakeSocket) {
  const calls: Array<{ url: string | undefined; options: unknown }> = [];
  const impl = ((url: string | undefined, options: unknown) => {
    calls.push({ url, options });
    return socket;
  }) as unknown as typeof io;
  return { calls, impl };
}

describe('useSocket with a fake socket factory (pure)', () => {
  it('served mode: creates a same-origin socket and wires status events', async () => {
    const fake = new FakeSocket();
    const { calls, impl } = makeFakeIo(fake);
    const deps: UseSocketDeps = { mode: 'served', hostUrl: null, ioImpl: impl };
    const us = useSocket(deps);

    expect(us.target).toEqual({ mode: 'served', url: undefined, ok: true });
    expect(us.socket).toBe(fake);
    expect(calls).toEqual([{ url: undefined, options: SOCKET_OPTIONS }]);
    expect(us.status.value).toBe('disconnected');

    expect(us.connect()).toBe(true);
    expect(fake.connectCalls).toBe(1);
    expect(us.status.value).toBe('connecting');

    fake.completeConnect();
    expect(us.status.value).toBe('connected');

    // Idempotent: already connected.
    expect(us.connect()).toBe(false);
    expect(fake.connectCalls).toBe(1);

    us.disconnect();
    expect(fake.disconnectCalls).toBe(1);
    expect(us.status.value).toBe('disconnected');

    // Idempotent: already down.
    us.disconnect();
    expect(fake.disconnectCalls).toBe(1);
  });

  it('standalone mode: connects to the configured host URL', () => {
    const fake = new FakeSocket();
    const { calls, impl } = makeFakeIo(fake);
    const us = useSocket({
      mode: 'standalone',
      hostUrl: '  http://192.168.1.5:8080 ',
      ioImpl: impl,
    });

    expect(us.target.ok).toBe(true);
    expect(calls[0]?.url).toBe('http://192.168.1.5:8080');
    expect(us.connect()).toBe(true);
    expect(fake.active).toBe(true);
  });

  it('standalone without a valid host URL: no socket, connect is a safe no-op', () => {
    const fake = new FakeSocket();
    const { calls, impl } = makeFakeIo(fake);
    const us = useSocket({ mode: 'standalone', hostUrl: 'relative/nope', ioImpl: impl });

    expect(us.target).toEqual({ mode: 'standalone', url: undefined, ok: false });
    expect(us.socket).toBeNull();
    // No socket was ever created.
    expect(calls).toHaveLength(0);
    expect(us.connect()).toBe(false);
    expect(calls).toHaveLength(0);
    expect(fake.connectCalls).toBe(0);
    expect(us.status.value).toBe('disconnected');
    expect(() => us.disconnect()).not.toThrow();
  });

  it('default deps in plain Node: no location, no storage ⇒ standalone, not connectable', () => {
    // Node has neither `globalThis.location` nor `globalThis.localStorage`,
    // so detectMode() ⇒ standalone and loadJoinPrefs().hostUrl ⇒ null.
    const fake = new FakeSocket();
    const { impl } = makeFakeIo(fake);
    const us = useSocket({ ioImpl: impl });

    expect(us.target.mode).toBe('standalone');
    expect(us.target.ok).toBe(false);
    expect(us.socket).toBeNull();
  });

  it('reports a failed connection attempt as disconnected', () => {
    const fake = new FakeSocket();
    const { impl } = makeFakeIo(fake);
    const us = useSocket({ mode: 'served', hostUrl: null, ioImpl: impl });

    expect(us.connect()).toBe(true);
    fake.failConnect();
    expect(us.status.value).toBe('disconnected');
  });

  it('rejects a reconnect attempt while a connect is still in flight', () => {
    const fake = new FakeSocket();
    const { impl } = makeFakeIo(fake);
    const us = useSocket({ mode: 'served', hostUrl: null, ioImpl: impl });

    us.connect();
    // Active but not yet connected: second attempt must be ignored.
    expect(us.connect()).toBe(false);
    expect(fake.connectCalls).toBe(1);
    us.disconnect();
    // Now it can connect again.
    expect(us.connect()).toBe(true);
    expect(fake.connectCalls).toBe(2);
    us.disconnect();
  });
});

describe('useSocket live (R2: real socket.io-client against a port-0 server)', () => {
  const http = createServer();
  const engine = new IoServer(http, { serveClient: false });

  beforeAll(async () => {
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', () => resolve()));
  });

  afterAll(async () => {
    for (const socket of engine.sockets.sockets.values()) {
      socket.disconnect(true);
    }
    // `engine.close()` also closes the underlying HTTP server.
    await new Promise<void>((resolve) => engine.close(() => resolve()));
  });

  function serverUrl(): string {
    const address = http.address();
    if (address === null || typeof address === 'string') {
      throw new Error('expected a TCP port');
    }
    return `http://127.0.0.1:${address.port}`;
  }

  it('connects, tracks status, and disconnects cleanly', async () => {
    const us = useSocket({ mode: 'standalone', hostUrl: serverUrl() });
    expect(us.target.ok).toBe(true);
    const socket = us.socket;
    if (socket === null) {
      throw new Error('expected a live socket');
    }

    // `connect()` reports `connecting` synchronously (we own the lifecycle).
    expect(us.connect()).toBe(true);
    expect(us.status.value).toBe('connecting');

    const connected = new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    await connected;
    expect(us.status.value).toBe('connected');
    expect(socket.connected).toBe(true);

    const disconnected = new Promise<void>((resolve) =>
      socket.once('disconnect', () => resolve()),
    );
    us.disconnect();
    await disconnected;
    expect(us.status.value).toBe('disconnected');
    expect(socket.connected).toBe(false);
  });

  it('settles to disconnected when the server is unreachable', async () => {
    // Grab a real port, then close the listener so connects get ECONNREFUSED.
    const tmp = createServer();
    await new Promise<void>((resolve) => tmp.listen(0, '127.0.0.1', () => resolve()));
    const address = tmp.address();
    if (address === null || typeof address === 'string') {
      throw new Error('expected a TCP port');
    }
    await new Promise<void>((resolve) => tmp.close(() => resolve()));

    const us = useSocket({ mode: 'standalone', hostUrl: `http://127.0.0.1:${address.port}` });
    expect(us.target.ok).toBe(true);
    const socket = us.socket;
    if (socket === null) {
      throw new Error('expected a live socket');
    }

    const settled = new Promise<void>((resolve) =>
      socket.once('connect_error', () => resolve()),
    );
    us.connect();
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      settled,
      new Promise<void>((resolve) => {
        watchdog = setTimeout(resolve, 10_000);
      }),
    ]);
    clearTimeout(watchdog);
    expect(us.status.value).toBe('disconnected');
    expect(socket.connected).toBe(false);
    // Release any in-flight transport handles.
    us.disconnect();
  }, 15_000);
});
