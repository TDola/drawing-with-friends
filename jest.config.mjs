// Run via `npm test` (adds --experimental-vm-modules so ESM + TS work).
const esmTs = (tsconfig) => ({
  extensionsToTreatAsEsm: ['.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { useESM: true, tsconfig, diagnostics: true }] },
});

export default {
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
