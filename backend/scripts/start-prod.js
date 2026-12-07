const { execFileSync } = require('node:child_process');
const path = require('node:path');

execFileSync(process.execPath, [path.join(__dirname, 'migrate-only.js')], {
    stdio: 'inherit',
    env: process.env,
});

require('./run-with-schema');
