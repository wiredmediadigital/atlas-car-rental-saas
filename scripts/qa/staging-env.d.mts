export declare const STAGING_PROJECT: string
export declare const PRODUCTION_PROJECT: string
export declare const ENV_FILES: string[]

export interface ServiceKeyClaims {
  shape: 'jwt' | 'sb_secret' | 'unknown'
  ref: string | null
  role: string | null
}

export interface StagingEnv {
  projectRef: string
  supabaseUrl: string
  dbUrl: string
  serviceRoleKey: string
  serviceKeyShape: ServiceKeyClaims['shape']
  publishableKey: string | null
}

export declare function parseEnvFile(text: string): Record<string, string>
export declare function mergeEnvFiles(
  maps: Array<Record<string, string> | undefined>,
): Record<string, string>
export declare function serviceKeyClaims(key: unknown): ServiceKeyClaims
export declare function assertStagingEnv(raw: Record<string, string>): StagingEnv
export declare function loadStagingEnv(options?: { files?: string[] }): StagingEnv
