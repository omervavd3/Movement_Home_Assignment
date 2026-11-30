/**
 * One `npm test` runs every `*.test.ts` file under src/, so each module
 * keeps its tests next to its code and no central test file is needed.
 *
 * @type {import('jest').Config}
 */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  clearMocks: true,
  restoreMocks: true,
};
