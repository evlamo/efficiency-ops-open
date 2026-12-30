import { text } from "../../../core/fields.ts";
import { AskButton } from "../../../web/kit/index.ts";
import { type FoundVisit, schedulingApi } from "./api.ts";

export function CancelVisit({ visit: { id, version } }: { visit: FoundVisit }) {
  const cancel = schedulingApi.useAction("cancel", "Visit canceled");
  return (
    <AskButton
      label="Cancel the visit"
      about="It comes off the schedule and My day. The visit and its history stay on the job."
      shape={{ reason: text("Why cancel it?", { max: 300 }) }}
      also={{ id, version }}
      action={cancel}
      submit="Cancel the visit"
      danger
      cancelLabel="Keep the visit"
    />
  );
}
