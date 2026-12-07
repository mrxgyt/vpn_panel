const { spawnSync } = require('node:child_process');
const { ensureBillingSchemaEnv } = require('./schema-env');

ensureBillingSchemaEnv();

const prismaEntry = require.resolve('prisma/build/index.js');

const migrate = spawnSync(process.execPath, [prismaEntry, 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: process.env,
});

if (migrate.status !== 0) {
    process.exit(migrate.status ?? 1);
}
