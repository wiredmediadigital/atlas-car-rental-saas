/** Types for the disposable real-PostgreSQL concurrency harness; see pg-harness.mjs. */
import type { Client } from 'pg'

export declare const POSTGRES_IMAGE: string
/** The locale the cluster is initialised with. Staging-equivalent, stated not inherited. */
export declare const POSTGRES_LOCALE: string

export interface DisposablePostgres {
  connectionString: string
  containerName: string
  port: number
  stop: () => Promise<void>
}

export interface BlockedBackend {
  wait_event_type: string
  wait_event: string | null
  state: string | null
  query: string | null
}

export declare function migrationFiles(directory?: string): string[]
export declare function startDisposablePostgres(options?: {
  label?: string
}): Promise<DisposablePostgres>
export declare function replayMigrations(
  containerName: string,
  options?: { files?: readonly string[] },
): Promise<number>
export declare function psql(containerName: string, sql: string): Promise<string>
export declare function waitUntilBlocked(
  client: Client,
  backendPid: number,
  options?: { timeoutMs?: number },
): Promise<BlockedBackend>
export declare function waitUntilUnblocked(
  client: Client,
  backendPid: number,
  options?: { timeoutMs?: number },
): Promise<boolean>
