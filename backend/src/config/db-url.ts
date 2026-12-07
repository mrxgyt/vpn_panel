export function withDatabaseSchema(databaseUrl: string, schema?: string): string {
    // На управляемых PostgreSQL (Northflank Free/Standard) обычный пользователь имеет права только на схему public
    // и не имеет права CREATE SCHEMA на базе данных. Таблицы биллинга имеют префикс app_billing_*, поэтому
    // безопасно живут в public рядом с Remnawave без конфликтов.
    const trimmed = schema?.trim();
    const target = !trimmed || trimmed === 'billing' ? 'public' : trimmed;
    try {
        const parsed = new URL(databaseUrl);
        if (!parsed.searchParams.has('schema')) {
            parsed.searchParams.set('schema', target);
            return parsed.toString();
        }
        return databaseUrl;
    } catch {
        return databaseUrl;
    }
}
