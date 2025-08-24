const { spawn } = require('child_process');
const path = require('path');

// Colors for console output
const colors = {
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  reset: '\x1b[0m',
  bold: '\x1b[1m'
};

const log = (message, color = 'reset') => {
  console.log(`${colors[color]}${message}${colors.reset}`);
};

const runTests = async () => {
  log('🚀 Starting comprehensive test suite...', 'bold');
  
  const testFiles = [
    'cors-headers.test.js',
    'error-handling.test.js', 
    'database-connection.test.js',
    'model-validation.test.js',
    'server-lifecycle.test.js',
    'edge-cases.test.js',
    'integration.test.js'
  ];

  log('\n📋 Test files to run:', 'blue');
  testFiles.forEach(file => log(`   ✓ ${file}`, 'green'));

  log('\n🔧 Running tests with coverage...', 'yellow');

  const jestArgs = [
    '--coverage',
    '--verbose',
    '--detectOpenHandles',
    '--forceExit',
    '--maxWorkers=1', // Run tests sequentially for better database handling
    '--testTimeout=30000',
    ...testFiles.map(file => `**/${file}`)
  ];

  try {
    const jestProcess = spawn('npx', ['jest', ...jestArgs], {
      stdio: 'inherit',
      cwd: process.cwd()
    });

    return new Promise((resolve, reject) => {
      jestProcess.on('close', (code) => {
        if (code === 0) {
          log('\n✅ All tests completed successfully!', 'green');
          log('\n📊 Coverage report generated.', 'blue');
          resolve(code);
        } else {
          log('\n❌ Some tests failed.', 'red');
          reject(new Error(`Jest exited with code ${code}`));
        }
      });

      jestProcess.on('error', (error) => {
        log(`\n❌ Error running tests: ${error.message}`, 'red');
        reject(error);
      });
    });
  } catch (error) {
    log(`\n❌ Failed to start test runner: ${error.message}`, 'red');
    throw error;
  }
};

// Enhanced Jest configuration
const jestConfig = {
  testEnvironment: 'node',
  setupFilesAfterEnv: ['<rootDir>/test-setup.js'],
  collectCoverage: true,
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  collectCoverageFrom: [
    'server.js',
    'models.js',
    'test-helpers.js',
    'test-setup.js'
  ],
  coverageThreshold: {
    global: {
      branches: 85,
      functions: 85,
      lines: 85,
      statements: 85
    }
  },
  testMatch: [
    '**/*.test.js'
  ],
  testTimeout: 30000,
  maxWorkers: 1,
  verbose: true
};

// Export configuration for package.json
const packageJsonScript = {
  "test": "NODE_ENV=test jest",
  "test:coverage": "NODE_ENV=test jest --coverage",
  "test:watch": "NODE_ENV=test jest --watch",
  "test:ci": "NODE_ENV=test jest --coverage --ci --watchAll=false --maxWorkers=1"
};

if (require.main === module) {
  runTests()
    .then(() => {
      log('\n🎉 Test suite completed!', 'bold');
      process.exit(0);
    })
    .catch((error) => {
      log(`\n💥 Test suite failed: ${error.message}`, 'red');
      process.exit(1);
    });
}

module.exports = {
  runTests,
  jestConfig,
  packageJsonScript
};