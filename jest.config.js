module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.js'],
  verbose: true,
  // Run serially so DB state is predictable
  maxWorkers: 1,
  // Clean up after each test file
  clearMocks: true,
};
