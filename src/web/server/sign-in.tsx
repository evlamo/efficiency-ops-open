import { type Brand, signInInput } from "../../core/account.ts";
import { useActing } from "../data.tsx";
import { useHasKept } from "../kept.ts";
import { Form, Notice } from "../kit/index.ts";
import { GatePage } from "./gate-page.tsx";

export function SignInPage({ brand }: { brand: Brand | null }) {
  const signIn = useActing("account", "signIn");
  const hasKept = useHasKept();
  return (
    <GatePage brand={brand} title="Sign in">
      {hasKept && (
        <Notice tone="warn">
          You were signed out before this was saved. What you typed is kept on this page, and comes
          back when the same person signs in.
        </Notice>
      )}
      <Form shape={signInInput} action={signIn} submit="Sign in" onDone={() => undefined} />
      <p className="soft small">
        Forgot your password? Ask an owner for a new sign-in link. Owners can make their own on the
        server.
      </p>
    </GatePage>
  );
}
