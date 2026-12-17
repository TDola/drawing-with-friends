import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createApp, type App } from '../src/app.ts';

const HOST_KEY = '23456789';

describe('createApp', () => {
  let app: App;
  let port: number;

  beforeAll(async () => {
    app = createApp({ clientOrigin: 'http://localhost:5173', hostKey: HOST_KEY });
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

describe('createApp with clientDistDir (R1 static serving)', () => {
  let app: App;
  let port: number;
  let distDir: string;

  beforeAll(async () => {
    distDir = mkdtempSync(path.join(os.tmpdir(), 'dwf-dist-'));
    writeFileSync(path.join(distDir, 'index.html'), '<html>dwf</html>');
    app = createApp({
      clientOrigin: 'http://localhost:5173',
      hostKey: HOST_KEY,
      clientDistDir: distDir,
    });
    await new Promise<void>((resolve) => app.http.listen(0, resolve));
    port = (app.http.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await app.io.close();
    rmSync(distDir, { recursive: true, force: true });
  });

  it('serves the built index at / and keeps the health endpoint', async () => {
    const indexRes = await fetch(`http://127.0.0.1:${port}/`);
    expect(indexRes.status).toBe(200);
    expect(await indexRes.text()).toContain('dwf');

    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(await healthRes.json()).toEqual({ status: 'ok' });
  });

  it('404s for missing static files without crashing', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/missing.js`);
    expect(res.status).toBe(404);
  });
});
