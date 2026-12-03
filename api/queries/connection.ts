import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2";
import { env } from "../lib/env";
import * as schema from "@db/schema";
import * as relations from "@db/relations";

const fullSchema = { ...schema, ...relations };

export function buildPoolOptions(): mysql.PoolOptions {
  const poolSize = Number(process.env.DB_POOL_SIZE || 5);
  const base: mysql.PoolOptions = {
    enableKeepAlive: true,
    keepAliveInitialDelay: 10_000,
    waitForConnections: true,
    connectionLimit: Number.isFinite(poolSize) && poolSize > 0 ? poolSize : 5,
  };
  try {
    const u = new URL(env.databaseUrl);
    const sslParam = u.searchParams.get("ssl");
    const isHostedTls = /\.(tidbcloud\.com|aivencloud\.com|psdb\.cloud)$/i.test(u.hostname);
    const useSsl =
      (sslParam !== null && sslParam !== "false" && sslParam !== "0") ||
      process.env.DATABASE_SSL === "true" ||
      (isHostedTls && sslParam !== "false" && sslParam !== "0");
    if (useSsl) {
      u.searchParams.delete("ssl");
      return {
        ...base,
        uri: u.toString(),
        ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true },
      };
    }
    return { ...base, uri: u.toString() };
  } catch {
    return { ...base, uri: env.databaseUrl };
  }
}

function createInstance() {
  const pool = mysql.createPool(buildPoolOptions());
  return drizzle(pool, {
    mode: "default",
    schema: fullSchema,
  });
}

let instance: ReturnType<typeof createInstance> | undefined;

export function getDb() {
  return (instance ??= createInstance());
}
