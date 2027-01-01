/* Telling a full disk from other trouble. */

const SQLITE_FULL = 13;

export function isDiskFull(error: unknown): boolean {
  const { errcode, code } = (error ?? {}) as { errcode?: number; code?: string };
  return errcode === SQLITE_FULL || code === "ENOSPC";
}
