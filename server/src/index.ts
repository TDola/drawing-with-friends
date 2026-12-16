import { createApp } from './app.ts';

const port = Number(process.env['PORT'] ?? 9090);
const clientOrigin = process.env['CLIENT_ORIGIN'] ?? 'http://localhost:5173';

const { http } = createApp({ clientOrigin });
http.listen(port, () => {
  console.log(`server listening on :${port}`);
});
