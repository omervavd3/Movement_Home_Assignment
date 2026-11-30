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
  // The generated Prisma client imports its TypeScript files as `./x.js`
  // (the NodeNext convention); let Jest resolve those to the `.ts` sources.
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  clearMocks: true,
  restoreMocks: true,
};
