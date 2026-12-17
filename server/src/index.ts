import path from 'node:path';
import { createApp, type AppOptions } from './app.ts';
import { generateCode } from './util/codes.ts';

const port = Number(process.env['PORT'] ?? 9090);
const clientOrigin = process.env['CLIENT_ORIGIN'] ?? 'http://localhost:5173';

// R4: host key comes from HOST_KEY or is generated (8 unambiguous chars).
// Logged ONCE at startup — the only place it may appear.
const envHostKey = process.env['HOST_KEY'];
const hostKey =
  typeof envHostKey === 'string' && envHostKey.length > 0 ? envHostKey : generateCode(8);
console.log(`Host key (share with no one): ${hostKey}`);

const options: AppOptions = { clientOrigin, hostKey };
// R1: SERVE_CLIENT=1 → serve the built client at `/` (dev mode: Vite proxies instead).
if (process.env['SERVE_CLIENT'] === '1') {
  options.clientDistDir = path.resolve(import.meta.dirname, '../../client/dist');
}

const { http } = createApp(options);
http.listen(port, () => {
  console.log(`server listening on :${port}`);
});
