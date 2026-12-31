export interface StagingAuthOptions {
  supabaseUrl: string
  serviceRoleKey: string
  publishableKey: string
  fetchImpl?: unknown
  /** Reads the local clock. Injectable so clock handling can be pinned. */
  clockImpl?: () => number
  sleepImpl?: (milliseconds: number) => Promise<void>
}

export interface AuthUser {
  id: string
  email?: string
  [key: string]: unknown
}

export interface AuthSession {
  access_token: string
  refresh_token?: string
  user?: AuthUser
  [key: string]: unknown
}

export interface EnrolledFactor {
  id: string
  totp?: { secret?: string; qr_code?: string; uri?: string }
  [key: string]: unknown
}

export interface StagingAuth {
  origin: string
  /** Measures the local clock against the server's; returns local minus server. */
  syncClock(): Promise<{ skewMs: number }>
  /** This instant, as the server would date it. */
  serverNow(): number
  createUser(input: {
    email: string
    password: string
    metadata?: Record<string, unknown>
  }): Promise<AuthUser>
  listUsers(options?: { page?: number; perPage?: number }): Promise<{ users: AuthUser[] }>
  getUser(userId: string): Promise<AuthUser>
  updateUser(userId: string, changes: Record<string, unknown>): Promise<AuthUser>
  deleteFactor(userId: string, factorId: string): Promise<unknown>
  deleteUser(userId: string): Promise<unknown>
  signIn(input: { email: string; password: string }): Promise<AuthSession>
  enrolTotp(input: { accessToken: string; friendlyName: string }): Promise<EnrolledFactor>
  listFactors(input: {
    accessToken: string
  }): Promise<{ all?: EnrolledFactor[]; totp?: EnrolledFactor[] }>
  verifyTotp(input: {
    accessToken: string
    factorId: string
    secret: string
    now?: number
  }): Promise<AuthSession>
}

export declare function createStagingAuth(options: StagingAuthOptions): StagingAuth
