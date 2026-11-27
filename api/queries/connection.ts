import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2";
import { env } from "../lib/env";
import * as schema from "@db/schema";
import * as relations from "@db/relations";

const fullSchema = { ...schema, ...relations };

function createInstance() {
  const pool = mysql.createPool({
    uri: env.databaseUrl,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10_000,
    waitForConnections: true,
    connectionLimit: 10,
  });
  return drizzle(pool, {
    mode: "default",
    schema: fullSchema,
  });
}

let instance: ReturnType<typeof createInstance> | undefined;

export function getDb() {
  return (instance ??= createInstance());
}
