import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { OFFICIAL_NODES } from "../data/official-nodes.js";
import { getEnv } from "../lib/env.js";
import * as schema from "./schema.js";

export type AppDb = PostgresJsDatabase<typeof schema>;

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL 未配置，请填入乡建DAO PostgreSQL 连接串");
    this.name = "DatabaseNotConfiguredError";
  }
}

let dbInstance: AppDb | null = null;
let nodesSeedPromise: Promise<void> | null = null;

export function isDatabaseConfigured(): boolean {
  return Boolean(getEnv().databaseUrl);
}

export function getDb(): AppDb {
  const url = getEnv().databaseUrl;
  if (!url) {
    throw new DatabaseNotConfiguredError();
  }
  if (!dbInstance) {
    const client = postgres(url, {
      max: 10,
      idle_timeout: 20,
      connect_timeout: 10,
    });
    dbInstance = drizzle(client, { schema });
  }
  return dbInstance;
}

export async function ensureOfficialNodesSeeded(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  if (!nodesSeedPromise) {
    nodesSeedPromise = (async () => {
      const db = getDb();
      for (const n of OFFICIAL_NODES) {
        await db
          .insert(schema.nodes)
          .values({
            id: n.id,
            name: n.name,
            shortName: n.shortName,
            clusterId: n.clusterId,
            clusterName: n.clusterName,
            province: n.province,
            city: n.city,
            description: n.description,
            logoUrl: n.logoUrl,
            latWgs84: n.lat,
            lngWgs84: n.lng,
            safeBoxJson: n.safeBox ?? null,
            status: "upcoming",
          })
          .onConflictDoNothing();
      }
    })().catch((err) => {
      nodesSeedPromise = null;
      throw err;
    });
  }
  return nodesSeedPromise;
}

export async function appendActionEvent(
  executor: Pick<AppDb, "insert">,
  event: {
    actorUserId: string | null;
    subjectType: "user" | "merchant" | "node";
    subjectId: string;
    action: string;
    payload?: Record<string, unknown>;
  }
): Promise<void> {
  await executor.insert(schema.actionEvents).values({
    actorUserId: event.actorUserId,
    subjectType: event.subjectType,
    subjectId: event.subjectId,
    action: event.action,
    payloadJson: event.payload ?? {},
  });
}
