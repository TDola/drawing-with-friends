import path from 'node:path';
import { createApp, type AppOptions } from './app.ts';

const port = Number(process.env['PORT'] ?? 9090);
const clientOrigin = process.env['CLIENT_ORIGIN'] ?? 'http://localhost:5173';

const options: AppOptions = { clientOrigin };
// R1: SERVE_CLIENT=1 → serve the built client at `/` (dev mode: Vite proxies instead).
if (process.env['SERVE_CLIENT'] === '1') {
  options.clientDistDir = path.resolve(import.meta.dirname, '../../client/dist');
}

const { http } = createApp(options);
http.listen(port, () => {
  console.log(`server listening on :${port}`);
});
