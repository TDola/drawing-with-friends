// Run via `npm test` (adds --experimental-vm-modules so ESM + TS work).
//
// Coverage (T01): thresholds and collectCoverageFrom MUST live at the root —
// in projects mode they are ignored (or rejected) in individual project configs.
//
// Excluded from the gate: .vue SFCs (no SFC test harness — see AGENTS.md),
// type declarations, node_modules, dist, and framework entry points
// (main.ts / index.ts glue; tested via the modules they load).
const esmTs = (tsconfig) => ({
  extensionsToTreatAsEsm: ['.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { useESM: true, tsconfig, diagnostics: true }] },
});

export default {
  collectCoverageFrom: [
    '**/src/**/*.ts', // .vue SFCs and node_modules/dist are outside this glob
    '!**/src/(main|index).ts', // framework entry glue
    '!**/*.d.ts', // type declarations
  ],
  coverageThreshold: {
    global: { lines: 80, functions: 80, branches: 80, statements: 80 },
  },
  projects: [
    {
      displayName: 'server',
      rootDir: 'server',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/test/**/*.test.ts'],
      ...esmTs('<rootDir>/tsconfig.json'),
    },
    {
      displayName: 'client',
      rootDir: 'client',
      testEnvironment: 'jsdom',
      testMatch: ['<rootDir>/test/**/*.test.ts'],
      ...esmTs('<rootDir>/tsconfig.json'),
    },
  ],
};
