/* Talks to src/server. Every question and every change is one POST to /api. */
import { Refusal, type RefusalAbout, type RefusalKind } from "../../core/refusal.ts";
import { type Client, Unreachable } from "../client.ts";
import { forgetTyped } from "../kept.ts";
import { hrefTo } from "../router.ts";
import { hasSaves } from "../saves.ts";

interface Refused {
  kind?: RefusalKind;
  message: string;
  fields?: Record<string, string>;
  about?: RefusalAbout;
}

/** What a proxy answers while the server behind it is away. */
const AWAY = [502, 503, 504];

/** Give a silent server a limit. A timed-out save is unanswered, not refused. */
const PATIENCE_MS = 20_000;

async function send(address: string, body: object, byItself = false): Promise<unknown> {
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(address, {
      method: "POST",
      headers: { "content-type": "application/json", ...(byItself && { "x-background": "1" }) },
      body: JSON.stringify(body),
      signal:
        byItself || ("receiptKey" in body && body.receiptKey)
          ? AbortSignal.timeout(PATIENCE_MS)
          : undefined,
    });
    if (AWAY.includes(response.status)) throw new Unreachable();
    answer = await response.json();
  } catch {
    throw new Unreachable();
  }
  if (response.ok) return answer;
  const { kind, message, fields, about } = answer as Refused;
  throw kind ? new Refusal(kind, message, fields, about) : new Error(message);
}

export function createServerClient(): Client {
  const listeners = new Set<(atOnce?: boolean) => void>();
  const tell = (atOnce?: boolean) => {
    for (const listener of listeners) listener(atOnce);
  };
  document.addEventListener("visibilitychange", () => {
    // While a save is open, typing must not delay finding out who came back.
    if (document.visibilityState === "visible") tell(hasSaves());
  });
  let isSignedIn = true;

  async function ask(address: string, body: object, byItself?: boolean) {
    try {
      const answer = await send(address, body, byItself);
      isSignedIn = true;
      return answer;
    } catch (error) {
      const ended = error instanceof Refusal && error.kind === "signedOut";
      if (error instanceof Refusal && error.about.isOtherPerson && address === "/api/receipt/check")
        tell(true);
      // Once is enough: the gate then asks who is signed in and shows the sign-in page.
      if (ended && isSignedIn) {
        isSignedIn = false;
        tell(true);
      }
      throw error;
    }
  }

  const run: Client["run"] = (moduleId, name, input, receiptKey, shownTo, shownCurrency) =>
    ask(`/api/${moduleId}/${name}`, { input, receiptKey, shownTo, shownCurrency });

  return {
    run,
    readByItself: (moduleId, name, input) => ask(`/api/${moduleId}/${name}`, { input }, true),
    onOutsideChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    account: {
      async signOut() {
        await run("account", "signOut", {});
        // Loading everything again leaves nothing of this person in memory.
        forgetTyped();
        window.location.replace(hrefTo(""));
        window.location.reload();
      },
      async inviteLink(personId) {
        const token = await run("account", "makeLink", { id: personId });
        return new URL(hrefTo(`join/${token}`), window.location.origin).href;
      },
    },
  };
}
