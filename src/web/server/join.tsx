import { type Brand, type Invitation, joinInput } from "../../core/account.ts";
import { useActing, useReading } from "../data.tsx";
import { Form, LinkButton, Loaded } from "../kit/index.ts";
import { goInstead } from "../router.ts";
import { GatePage } from "./gate-page.tsx";

/** Where a sign-in link leads: choosing a password, for the first time or after forgetting one. */
interface JoinPageProps {
  token: string;
  /** For a link that has ended, which no longer says whose it was. */
  brand: Brand | null;
}

export function JoinPage({ token, brand: usualBrand }: JoinPageProps) {
  const reading = useReading<Invitation>("account", "openLink", { token });
  const join = useActing("account", "join");
  const isUsed = reading.error && "kind" in reading.error && !reading.data;
  if (isUsed) {
    return (
      <GatePage brand={usualBrand} title="This link does not work" about={reading.error?.message}>
        <div className="actions">
          <LinkButton to="">Go to sign in</LinkButton>
        </div>
      </GatePage>
    );
  }
  return (
    <Loaded from={reading}>
      {({ name, email, brand }) => (
        <GatePage
          brand={brand}
          title={`Welcome, ${name}`}
          about={`Choose a password for ${email}. You will use both to sign in.`}
        >
          <Form
            shape={joinInput}
            also={{ token }}
            action={join}
            submit="Save and sign in"
            onDone={() => goInstead("")}
          />
        </GatePage>
      )}
    </Loaded>
  );
}
