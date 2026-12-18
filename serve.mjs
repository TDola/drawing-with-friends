// Cross-platform production launcher (works in PowerShell, cmd, and Git Bash,
// where `VAR=1 npm start` inline env syntax does not).
// Sets sane defaults for env the server reads, then starts it. Any env var you
// set beforehand wins, e.g.: PORT=9191 npm run serve
process.env['SERVE_CLIENT'] ??= '1';
process.env['PORT'] ??= '9090';
process.env['CLIENT_ORIGIN'] ??= 'http://localhost:5173';

await import('./server/src/index.ts');
