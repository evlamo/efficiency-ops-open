import { Form, LinkButton, Page } from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { newPartInput, partDetails } from "../schema.ts";
import { inventoryApi } from "./api.ts";
import { LoadedPart, type OfficePart } from "./office.tsx";

export function PartForm({ id }: PageProps) {
  if (!id) return <NewPart />;
  return <LoadedPart id={id}>{(part) => <EditPart part={part} />}</LoadedPart>;
}

function NewPart() {
  const add = inventoryApi.useAction("addPart", "Part added");
  return (
    <Page title="New part" back={{ to: "inventory", label: "Inventory" }} narrow>
      <Form
        shape={newPartInput}
        action={add}
        submit="Add part"
        cancel={<LinkButton to="inventory">Cancel</LinkButton>}
        onDone={({ id }) => goInstead(`inventory/${id}`)}
      />
    </Page>
  );
}

function EditPart({ part }: { part: OfficePart }) {
  const save = inventoryApi.useAction("editPart", "Part saved");
  const page = `inventory/${part.id}`;
  const { unit, ...rest } = partDetails;
  // Its counts are numbers of this unit, so there is nothing to choose once there are any.
  const [shape, also] = part.isUnitFixed ? [rest, { unit: part.unit }] : [partDetails, {}];
  return (
    <Page title="Edit part" back={{ to: page, label: part.name }} narrow>
      <Form
        shape={shape}
        start={part}
        also={{ ...also, id: part.id, version: part.version }}
        action={save}
        submit="Save"
        cancel={<LinkButton to={page}>Cancel</LinkButton>}
        onDone={() => goInstead(page)}
      />
    </Page>
  );
}
