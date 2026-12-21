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
  if (ssl) {
    for (const [name] of new URL(databaseUrl).searchParams) {
      if (connectionStringTlsParameters.has(name.toLowerCase())) {
        throw new Error(
          "DATABASE_URL must not specify TLS parameters when DATABASE_SSL=true",
        );
      }
    }
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 10_000,
    ssl: ssl ? { rejectUnauthorized: false } : false,
  });

  // pg removes the broken idle client. An unhandled error would terminate Node.
  pool.on("error", () => {
    console.error(JSON.stringify({ event: "postgres_idle_client_error" }));
  });
  return pool;
}
