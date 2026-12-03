/** Types for the QA harness's second-factor code generator; see totp.mjs. */

export declare const DEFAULT_PERIOD_SECONDS: number
export declare const DEFAULT_DIGITS: number

export interface TotpOptions {
  digits?: number
  periodSeconds?: number
  algorithm?: string
}

export interface TotpForTyping {
  /** The code to type. */
  code: string
  /** How long to wait before it becomes valid; 0 when it already is. */
  waitMilliseconds: number
  /** How long it stays valid once it is. */
  validForMilliseconds: number
}

export declare function base32Decode(secret: string): Buffer
export declare function counterAt(epochMilliseconds: number, periodSeconds?: number): number
export declare function hotp(
  keyBytes: Buffer,
  counter: number,
  options?: { digits?: number; algorithm?: string },
): string
export declare function totp(
  secret: string,
  atMilliseconds: number,
  options?: TotpOptions,
): string
export declare function millisecondsRemaining(
  atMilliseconds: number,
  periodSeconds?: number,
): number
export declare function totpForTyping(
  secret: string,
  atMilliseconds: number,
  options?: TotpOptions & { minimumMilliseconds?: number },
): TotpForTyping
