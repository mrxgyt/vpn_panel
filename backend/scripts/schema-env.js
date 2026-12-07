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

function ensureBillingSchemaEnv() {
    const schema = process.env.DB_SCHEMA ?? 'billing';
    if (process.env.DATABASE_URL) {
        process.env.DATABASE_URL = applySchema(process.env.DATABASE_URL, schema);
    }
}

module.exports = { applySchema, ensureBillingSchemaEnv };
