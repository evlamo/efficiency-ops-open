import { useState } from "react";
import { Button, Dialog, Form } from "../../../web/kit/index.ts";
import { countOf } from "../rules.ts";
import { countInput } from "../schema.ts";
import { type FoundPart, inventoryApi } from "./api.ts";

/**
 * Keeps the count from when the dialog opened. If someone takes a part
 * meanwhile, the page behind it moves on, and saving has to be refused.
 */
export function CountButton({ part }: { part: FoundPart["part"] }) {
  const [seen, setSeen] = useState<number | null>(null);
  const count = inventoryApi.useAction("count", "Count saved");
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
              also={{ partId: part.id, seen }}
              action={count}
              submit="Save the count"
              cancel={<Button onClick={close}>Cancel</Button>}
              onDone={close}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
