/** Types for the concurrency-harness connection guard; see pg-target.mjs. */

export declare const STAGING_PROJECT: string
export declare const PRODUCTION_PROJECT: string

/** Returns the connection string when it is local; throws otherwise. */
export declare function assertLocalPostgres(connectionString: string | undefined | null): string
