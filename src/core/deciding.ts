/*
 * Nobody decides their own request, cost or hours. The one exception is a
 * company where nobody else could, because it would be stuck forever. Then the
 * screen shows DECIDING_ALONE and the history adds DECIDED_ALONE.
 */
import type { Person } from "./contract.ts";
import type { Role } from "./roles.ts";

export const DECIDING_ALONE =
  "No one else here can decide this, so you can. The history will show that.";
export const DECIDED_ALONE = "No one else could decide";

/** True when an active person other than this one has a role that may decide. */
export function someoneElseCanDecide(
  people: readonly Person[],
  roles: readonly Role[],
  personId: string,
): boolean {
  return people.some(({ id, active, role }) => active && id !== personId && roles.includes(role));
}
