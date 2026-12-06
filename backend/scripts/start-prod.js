const { spawnSync } = require('node:child_process');
const path = require('node:path');

function applySchema(rawUrl, schema) {
    const trimmed = (schema || '').trim();
    if (!rawUrl || !trimmed) return rawUrl;
    try {
        const parsed = new URL(rawUrl);
        if (!parsed.searchParams.has('schema')) {
            parsed.searchParams.set('schema', trimmed);
            return parsed.toString();
        }
        return rawUrl;
    } catch {
        return rawUrl;
    }
}

const schema = process.env.DB_SCHEMA ?? 'billing';
if (process.env.DATABASE_URL) {
    process.env.DATABASE_URL = applySchema(process.env.DATABASE_URL, schema);
}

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

require('../dist/main.js');
