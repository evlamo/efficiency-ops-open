/* Decides between setting up, signing in and the app itself. */
import { useEffect, useState } from "react";
import type { AccountState } from "../../core/account.ts";
import { App } from "../app.tsx";
import { applyBrand } from "../brand.ts";
import { useReading } from "../data.tsx";
import { sessionEnded, sessionOf } from "../kept.ts";
import { Loaded } from "../kit/index.ts";
import { useRoute } from "../router.ts";
import { JoinPage } from "./join.tsx";
import { SetupPage } from "./setup.tsx";
import { SignInPage } from "./sign-in.tsx";

export function Gate() {
  const reading = useReading<AccountState>("account", "state", {});
  // Kept while it is read again, so the app stays on screen.
  const [state, setState] = useState<AccountState | null>(null);
  const { path } = useRoute();
  const { data } = reading;
  useEffect(() => {
    if (!data) return;
    if (data.brand) applyBrand(data.brand);
    if (data.personId) sessionOf(data.personId);
    else sessionEnded();
    setState(data);
  }, [data]);

  if (!state) return <Loaded from={reading}>{() => null}</Loaded>;
  const [first, token = ""] = path.split("/");
  if (first === "join" && token) return <JoinPage key={token} token={token} brand={state.brand} />;
  if (state.personId) return <App key={state.personId} />;
  return state.needsSetup ? <SetupPage brand={state.brand} /> : <SignInPage brand={state.brand} />;
}
