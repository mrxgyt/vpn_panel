export function withDatabaseSchema(databaseUrl: string, schema?: string): string {
    const trimmed = schema?.trim();
    if (!trimmed) {
        return databaseUrl;
    }
    try {
        const parsed = new URL(databaseUrl);
        if (!parsed.searchParams.has('schema')) {
            parsed.searchParams.set('schema', trimmed);
            return parsed.toString();
        }
        return databaseUrl;
    } catch {
        return databaseUrl;
    }
}
