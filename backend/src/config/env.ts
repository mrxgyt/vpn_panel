import { z } from 'zod';

const bool = z
    .enum(['true', 'false', '1', '0'])
    .default('false')
    .transform((v) => v === 'true' || v === '1');

const EnvSchema = z.object({
    NODE_ENV: z.string().default('development'),
    PORT: z.coerce.number().int().default(4000),
    /** Приоритетный порт биллинга (чтобы не конфликтовать с PORT=3000 от PaaS в едином контейнере с панелью) */
    BILLING_PORT: z.coerce.number().int().optional(),
    /** Через запятую; * = любой */
    CORS_ORIGINS: z.string().default('*'),

    DATABASE_URL: z.string().min(1),
    /** Имя схемы PostgreSQL для таблиц биллинга (позволяет делить одну БД с Remnawave без конфликтов) */
    DB_SCHEMA: z.string().default('billing'),

    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 chars'),
    DEVICE_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(365),
    ACCESS_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),

    ADMIN_TOKEN: z.string().min(24, 'ADMIN_TOKEN must be at least 24 chars'),

    REMNAWAVE_PANEL_URL: z.string().url().default('http://127.0.0.1:3000'),
    /** Можно оставить пустым при самом первом запуске до создания токена в панели */
    REMNAWAVE_API_TOKEN: z.string().default(''),
    /** Опционально: если панель закрыта Caddy с X-Api-Key */
    REMNAWAVE_CADDY_API_KEY: z.string().optional(),

    FREE_PLAN_CODE: z.string().default('free'),
    /** Опционально: UUID internal squads из Remnawave через запятую (удобно для PaaS/Northflank) */
    FREE_SQUAD_UUIDS: z.string().default(''),
    PRO_SQUAD_UUIDS: z.string().default(''),
    /** Дата окончания для бесплатных пользователей в Remnawave (там expireAt обязателен) */
    FREE_EXPIRE_AT: z.string().default('2099-12-31T00:00:00.000Z'),
    PLANS_FILE: z.string().default('config/plans.json'),
    PLANS_OVERWRITE_ON_START: bool,
    /** Обнулять трафик Pro-пользователя при продлении (для тарифов с лимитом) */
    RESET_TRAFFIC_ON_RENEW: bool,

    /** Публичный URL backend — используется для return_url/webhook платёжек */
    PUBLIC_URL: z.string().url().default('http://localhost:4000'),
    /** Куда вернуть пользователя после оплаты (страница «Оплата прошла, вернитесь в приложение») */
    PAYMENT_RETURN_URL: z.string().url().optional(),

    /** Включённые провайдеры через запятую: manual,yookassa,cryptobot */
    PAYMENT_PROVIDERS: z.string().default('manual'),
    PAYMENT_DEFAULT_PROVIDER: z.string().default('manual'),
    PAYMENT_MANUAL_INSTRUCTIONS: z
        .string()
        .default('Для оплаты напишите в поддержку и укажите номер платежа: {paymentId}'),

    YOOKASSA_SHOP_ID: z.string().optional(),
    YOOKASSA_SECRET_KEY: z.string().optional(),

    CRYPTOBOT_API_TOKEN: z.string().optional(),
    /** https://pay.crypt.bot/api или https://testnet-pay.crypt.bot/api */
    CRYPTOBOT_API_URL: z.string().url().default('https://pay.crypt.bot/api'),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

export function loadEnv(): Env {
    if (cached) return cached;
    const parsed = EnvSchema.safeParse(process.env);
    if (!parsed.success) {
        const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
        throw new Error(`Invalid environment configuration:\n${issues}`);
    }
    cached = parsed.data;
    return cached;
}

export const ENV = Symbol('ENV');
