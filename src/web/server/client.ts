/* Talks to src/server. Every question and every change is one POST to /api. */
import { Refusal, type RefusalAbout, type RefusalKind } from "../../core/refusal.ts";
import { type Client, Unreachable } from "../client.ts";
import { sessionEnded } from "../kept.ts";
import { hrefTo } from "../router.ts";

interface Refused {
  kind?: RefusalKind;
  message: string;
  fields?: Record<string, string>;
  about?: RefusalAbout;
}

/** What a proxy answers while the server behind it is away. */
const AWAY = [502, 503, 504];

async function send(address: string, body: object): Promise<unknown> {
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(address, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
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
    if (document.visibilityState === "visible") tell();
  });
  let isSignedIn = true;

  async function run(
    moduleId: string,
    name: string,
    input: unknown,
    receiptKey?: string,
    shownTo?: string,
  ) {
    try {
      const answer = await send(`/api/${moduleId}/${name}`, { input, receiptKey, shownTo });
      isSignedIn = true;
      return answer;
    } catch (error) {
      const ended = error instanceof Refusal && error.kind === "signedOut";
      // Once is enough: the gate then asks who is signed in and shows the sign-in page.
      if (ended && isSignedIn) {
        isSignedIn = false;
        sessionEnded();
        tell(true);
      }
      throw error;
    }
  }

  return {
    run,
    onOutsideChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    account: {
      async signOut() {
        await run("account", "signOut", {});
        // Loading everything again leaves nothing of this person in memory.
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
