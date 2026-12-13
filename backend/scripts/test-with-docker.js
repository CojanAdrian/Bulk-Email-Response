// Runs the backend tests against the throwaway MySQL in
// docker-compose.test.yml: starts it, builds both databases, runs Jest,
// and stops it again. Needs Docker Desktop running.
const { spawnSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const env = {
  ...process.env,
  DB_HOST: '127.0.0.1',
  DB_PORT: '3307',
  DB_USER: 'root',
  DB_PASSWORD: 'test',
  DB_NAME: 'bulkposting_dev',
  DB_NAME_TEST: 'bulkposting_test',
  ADMIN_USERNAME: process.env.ADMIN_USERNAME || 'admin',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'admin-test-only',
  SESSION_SECRET: process.env.SESSION_SECRET || 'test-secret',
  FRONTEND_ORIGIN: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
};

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit', shell: process.platform === 'win32' });
  return result.status === null ? 1 : result.status;
}

const compose = ['compose', '-f', 'docker-compose.test.yml'];
if (run('docker', [...compose, 'up', '-d', '--wait']) !== 0) {
  console.error('Could not start the test MySQL. Is Docker Desktop running?');
  process.exit(1);
}
let code = run('node', ['scripts/setup-db.js']);
if (code === 0) code = run('npx', ['jest', '--runInBand', '--forceExit', ...process.argv.slice(2)]);
run('docker', [...compose, 'down']);
process.exit(code);
