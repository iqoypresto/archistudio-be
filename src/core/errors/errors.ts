import { COMMON_ERRORS } from "./common-errors.js";
import { DOMAIN_ERRORS } from "./domain-errors.js";
export const AppErrors = { ...COMMON_ERRORS, ...DOMAIN_ERRORS } as const satisfies Record<string, { code: string; status: number; message: string }>;
export type AppErrorKey = keyof typeof AppErrors;
