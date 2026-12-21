import { Pool } from "pg";

export type Database = Pick<Pool, "query" | "connect">;

const connectionStringTlsParameters = new Set([
  "ssl",
  "sslcert",
  "sslkey",
  "sslmode",
  "sslnegotiation",
  "sslrootcert",
  "uselibpqcompat",
]);

export function createPool(databaseUrl: string, ssl: boolean): Pool {
  const url = new URL(databaseUrl);
  if (ssl) {
    for (const [name] of url.searchParams) {
      if (connectionStringTlsParameters.has(name.toLowerCase())) {
        throw new Error(
          "DATABASE_URL must not specify TLS parameters when DATABASE_SSL=true",
        );
      }
    }
  }

  return new Pool({
    connectionString: databaseUrl,
    ssl: ssl ? { rejectUnauthorized: !/^dpg-[a-z0-9]+-[a-z]$/.test(url.hostname) } : false,
  });
}
