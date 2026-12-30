import { changePasswordInput } from "../../core/account.ts";
import { useActing } from "../data.tsx";
import { Card, Form, Page } from "../kit/index.ts";
import { go } from "../router.ts";

export function PasswordPage() {
  const change = useActing("account", "changePassword", "Password changed");
  return (
    <Page title="Change your password" about="This signs you out everywhere else." narrow>
      <Card>
        <Form
          shape={changePasswordInput}
          action={change}
          submit="Change password"
          onDone={() => go("")}
        />
      </Card>
    </Page>
  );
}
