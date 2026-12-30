import { type Brand, setupInput } from "../../core/account.ts";
import { useActing } from "../data.tsx";
import { Form } from "../kit/index.ts";
import { go } from "../router.ts";
import { GatePage } from "./gate-page.tsx";

const { timeZone } = Intl.DateTimeFormat().resolvedOptions();

export function SetupPage({ brand }: { brand: Brand | null }) {
  const setUp = useActing("account", "setUp");
  return (
    <GatePage
      brand={brand}
      title="Set up your company"
      about="You will be the owner. Next, you can add your team and choose modules."
    >
      <Form
        shape={setupInput}
        start={{ company: brand?.name ?? "" }}
        suggests
        also={{ timeZone }}
        action={setUp}
        submit="Set up"
        onDone={() => go("settings/modules")}
      />
    </GatePage>
  );
}
