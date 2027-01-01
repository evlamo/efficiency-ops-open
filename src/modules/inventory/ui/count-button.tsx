import { useState } from "react";
import type { Typed } from "../../../web/data.tsx";
import { wantsForm } from "../../../web/kept.ts";
import { Button, Dialog, Form } from "../../../web/kit/index.ts";
import { countOf } from "../rules.ts";
import { countInput } from "../schema.ts";
import { type FoundPart, inventoryApi } from "./api.ts";

/**
 * Keeps the count from when the dialog opened. If someone takes a part
 * meanwhile, the page behind it moves on, and saving has to be refused.
 */
export function CountButton({ part }: { part: FoundPart["part"] }) {
  const submit = "Save the count";
  const partId = part.id;
  const [seen, setSeen] = useState<number | null>(() =>
    wantsForm(Object.keys(countInput), [submit, { partId }]) ? part.onHand : null,
  );
  const count = inventoryApi.useAction("count", "Count saved");
  // The count on opening is this form's version, not part of its identity.
  const action = {
    ...count,
    run: (
      { version, ...input }: Omit<Parameters<typeof count.run>[0], "seen"> & { version: number },
      ...typed: Typed
    ) => count.run({ ...input, seen: version }, ...typed),
  };
  const close = () => setSeen(null);
  return (
    <>
      <Button onClick={() => setSeen(part.onHand)}>Count</Button>
      {seen !== null && (
        <Dialog title={`Count ${part.name}`} onClose={close}>
          <div className="stack">
            <p className="soft">There should be {countOf(seen, part)}. Enter what is there.</p>
            <Form
              shape={countInput}
              start={{ counted: seen }}
              also={{ partId, version: seen }}
              action={action}
              submit={submit}
              cancel={<Button onClick={close}>Cancel</Button>}
              onDone={close}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
