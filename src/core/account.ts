/* What people type to get in. The server checks it, the sign-in pages draw it. */
import type { companyInput } from "./base/tables.ts";
import { email, type Infer, password, text } from "./fields.ts";

const newPassword = password("Password", {
  min: 10,
  hint: "At least 10 characters. A few unrelated words are good.",
  autofill: "new-password",
});
const usualPassword = password("Password", { autofill: "current-password" });

export const signInInput = {
  email: email("Email", { autofill: "username" }),
  password: usualPassword,
};

export const joinInput = { password: newPassword };

export const changePasswordInput = {
  current: { ...usualPassword, label: "Current password" },
  next: { ...newPassword, label: "New password" },
};

export const setupInput = {
  code: text("Setup code", { hint: "Printed in the window where the server was started." }),
  company: text("Company name", { max: 80 }),
  name: text("Your name", { max: 80 }),
  email: email("Your email", { max: 120, hint: "You sign in with this.", autofill: "username" }),
  password: newPassword,
};

type CompanyDetails = Infer<typeof companyInput>;
export type Brand = Pick<
  CompanyDetails,
  "name" | "color" | "logo" | "logoDark" | "tabTitle" | "icon"
>;

export interface AccountState {
  /** True until the first company exists. */
  needsSetup: boolean;
  /** The person who is signed in. */
  personId: string | null;
  /** Null when the server cannot know the company yet, because it holds several. */
  brand: Brand | null;
}

export interface Invitation {
  name: string;
  email: string;
  brand: Brand;
}
