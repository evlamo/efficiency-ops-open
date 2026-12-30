/** Fixed in this version. Every permission names the roles that have it. */
export type Role = "owner" | "manager" | "field";

export const ROLE_NAMES = {
  owner: "Owner",
  manager: "Office manager",
  field: "Field worker",
} as const satisfies Record<Role, string>;
