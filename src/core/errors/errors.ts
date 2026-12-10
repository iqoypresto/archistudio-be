import { COMMON_ERRORS } from "./common-errors.js";
import { DOMAIN_ERRORS } from "./domain-errors.js";
import { SITE_MANAGER_ERRORS } from "./site-manager-errors.js";
export const AppErrors = { ...SITE_MANAGER_ERRORS, ...COMMON_ERRORS, ...DOMAIN_ERRORS } as const satisfies Record<string, { code: string; status: number; message: string }>;
export type AppErrorKey = keyof typeof AppErrors;
