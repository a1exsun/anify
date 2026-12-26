import type { CorsOptions } from "cors";

const DEFAULT_ALLOWED_ORIGINS = "http://127.0.0.1:5173,http://localhost:5173";

export function buildCorsOptions(): CorsOptions {
  return {
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    origin(origin, callback) {
      const allowed = resolveAllowedOrigin(origin);

      callback(null, allowed);
    },
  };
}

export function parseAllowedOrigins(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? DEFAULT_ALLOWED_ORIGINS)
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
}

export function resolveAllowedOrigin(
  origin: string | undefined,
  rawAllowedOrigins = process.env.ALLOWED_CORS_ORIGINS,
): false | string {
  if (!origin) {
    return false;
  }

  return parseAllowedOrigins(rawAllowedOrigins).has(origin) ? origin : false;
}
