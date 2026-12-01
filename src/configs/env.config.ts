import "dotenv/config";
import { z } from "zod";

const DEFAULT_ACCESS_SECRET = "test-access-secret-key-min-16-chars";
const DEFAULT_REFRESH_SECRET = "test-refresh-secret-key-min-16-chars";
const DEFAULT_DATABASE_URL =
  "postgresql://postgres:postgres@localhost:5432/archistudio_test";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  TRUST_PROXY: z.string().default("false"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  DATABASE_URL: z
    .string()
    .min(1)
    .default(DEFAULT_DATABASE_URL),
  PG_POOL_MAX: z.coerce.number().int().min(1).max(20).default(1),
  PG_POOL_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(10000),
  PG_POOL_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(250).max(30000).default(5000),
  DIRECT_URL: z
    .string()
    .min(1)
    .default(DEFAULT_DATABASE_URL),
  JWT_ACCESS_SECRET: z.string().default(DEFAULT_ACCESS_SECRET),
  JWT_REFRESH_SECRET: z.string().default(DEFAULT_REFRESH_SECRET),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().positive().default(30),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REFRESH_TOKEN: z.string().optional(),
  GOOGLE_DRIVE_FOLDER_ID: z.string().optional(),
  FILE_SESSION_ENCRYPTION_KEY: z.string().optional(),
  UPLOAD_CLEANUP_TOKEN: z.string().default(""),
}).superRefine((value, context) => {
  if (value.NODE_ENV !== "production") {
    if (value.JWT_ACCESS_SECRET.length < 16) {
      context.addIssue({
        code: "custom",
        path: ["JWT_ACCESS_SECRET"],
        message: "JWT secret minimal 16 karakter.",
      });
    }
    if (value.JWT_REFRESH_SECRET.length < 16) {
      context.addIssue({
        code: "custom",
        path: ["JWT_REFRESH_SECRET"],
        message: "JWT secret minimal 16 karakter.",
      });
    }
    return;
  }

  const secrets = [value.JWT_ACCESS_SECRET, value.JWT_REFRESH_SECRET];
  const defaultSecrets = [DEFAULT_ACCESS_SECRET, DEFAULT_REFRESH_SECRET];
  secrets.forEach((secret, index) => {
    if (secret.length < 32 || defaultSecrets.includes(secret)) {
      context.addIssue({
        code: "custom",
        path: [index === 0 ? "JWT_ACCESS_SECRET" : "JWT_REFRESH_SECRET"],
        message: "Production requires a unique, non-default JWT secret of at least 32 characters.",
      });
    }
  });
  if (value.JWT_ACCESS_SECRET === value.JWT_REFRESH_SECRET) {
    context.addIssue({
      code: "custom",
      path: ["JWT_REFRESH_SECRET"],
      message: "Production access and refresh secrets must be different.",
    });
  }
  if (
    value.DATABASE_URL === DEFAULT_DATABASE_URL ||
    value.DIRECT_URL === DEFAULT_DATABASE_URL
  ) {
    context.addIssue({
      code: "custom",
      path: ["DATABASE_URL"],
      message: "Production requires explicit database connection strings.",
    });
  }
});

export const env = envSchema.parse(process.env);
export type EnvConfig = typeof env;
