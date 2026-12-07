const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { ensureBillingSchemaEnv } = require('./schema-env');

ensureBillingSchemaEnv();

const prismaBin =
    process.platform === 'win32'
        ? path.join(__dirname, '..', 'node_modules', '.bin', 'prisma.cmd')
        : path.join(__dirname, '..', 'node_modules', '.bin', 'prisma');

const migrate = spawnSync(prismaBin, ['migrate', 'deploy'], {
    stdio: 'inherit',
    env: process.env,
    shell: process.platform === 'win32',
});

if (migrate.status !== 0) {
    process.exit(migrate.status ?? 1);
}
