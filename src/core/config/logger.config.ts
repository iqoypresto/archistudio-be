import { inspect } from "node:util";
import winston from "winston";
import { env } from "./env.config.js";

const isProduction = env.NODE_ENV === "production";
const isTest = env.NODE_ENV === "test";
const useColors = !isProduction && !isTest && process.stdout.isTTY === true && !process.env.NO_COLOR;

winston.addColors({
  error: "red",
  warn: "yellow",
  info: "green",
  http: "cyan",
  verbose: "magenta",
  debug: "blue",
  silly: "gray",
});

const sharedFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
);

const readableFormat = winston.format.combine(
  winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss.SSS" }),
  winston.format.errors({ stack: true }),
  ...(useColors ? [winston.format.colorize({ all: true })] : []),
  winston.format.printf((info) => {
    const message = typeof info.message === "string"
      ? info.message
      : inspect(info.message, { depth: 4, compact: true });
    const metadata = Object.fromEntries(
      Object.entries(info).filter(([key]) => !["level", "message", "timestamp", "stack"].includes(key)),
    );
    const metadataText = info.event === "http_request" || Object.keys(metadata).length === 0
      ? ""
      : ` ${inspect(metadata, { colors: useColors, depth: 4, compact: true, breakLength: 120 })}`;
    const stackText = typeof info.stack === "string" ? `\n${info.stack}` : "";

    return `${info.timestamp} ${info.level.padEnd(5)} ${message}${metadataText}${stackText}`;
  }),
);

const jsonFormat = winston.format.combine(sharedFormat, winston.format.json());

export const logger = winston.createLogger({
  level: isProduction ? "http" : "debug",
  silent: isTest,
  format: isProduction ? jsonFormat : readableFormat,
  transports: [new winston.transports.Console()],
});
