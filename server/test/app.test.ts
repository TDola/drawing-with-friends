import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createApp, type App } from '../src/app.ts';

describe('createApp', () => {
  let app: App;
  let port: number;

  beforeAll(async () => {
    app = createApp({ clientOrigin: 'http://localhost:5173' });
    await new Promise<void>((resolve) => app.http.listen(0, resolve));
    port = (app.http.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await app.io.close();
  });

  it('serves a health check', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(await res.json()).toEqual({ status: 'ok' });
  });
});
