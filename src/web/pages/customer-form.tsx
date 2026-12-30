import { customerInput } from "../../core/base/tables.ts";
import { baseApi } from "../base-api.ts";
import { Form, LinkButton, Loaded, Page } from "../kit/index.ts";
import { goInstead } from "../router.ts";
import type { PageProps } from "../screens.ts";

export function CustomerForm({ id }: PageProps) {
  return id ? <EditCustomer id={id} /> : <NewCustomer />;
}

function NewCustomer() {
  const add = baseApi.useAction("addCustomer", "Customer added");
  return (
    <Page title="Add a customer" back={{ to: "customers", label: "Customers" }} narrow>
      <Form
        shape={customerInput}
        action={add}
        submit="Add customer"
        cancel={<LinkButton to="customers">Cancel</LinkButton>}
        onDone={({ id }) => goInstead(`customers/${id}`)}
      />
    </Page>
  );
}

function EditCustomer({ id }: { id: string }) {
  const save = baseApi.useAction("editCustomer", "Customer saved");
  const reading = baseApi.useQuery("customer", { id });
  return (
    <Loaded from={reading}>
      {({ customer }) => (
        <Page title="Edit customer" back={{ to: `customers/${id}`, label: customer.name }} narrow>
          <Form
            shape={customerInput}
            start={customer}
            also={{ id, version: customer.version }}
            action={save}
            submit="Save"
            cancel={<LinkButton to={`customers/${id}`}>Cancel</LinkButton>}
            onDone={() => goInstead(`customers/${id}`)}
          />
        </Page>
      )}
    </Loaded>
  );
}
