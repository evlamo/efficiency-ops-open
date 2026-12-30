import { Form, LinkButton, Page } from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import { requestInput } from "../schema.ts";
import { approvalsApi } from "./api.ts";

export function RequestForm() {
  const ask = approvalsApi.useAction("ask", "Request sent");
  return (
    <Page title="New request" back={{ to: "approvals", label: "Approvals" }} narrow>
      <Form
        shape={requestInput}
        action={ask}
        submit="Send request"
        cancel={<LinkButton to="approvals">Cancel</LinkButton>}
        onDone={({ id }) => goInstead(`approvals/${id}`)}
      />
    </Page>
  );
}
