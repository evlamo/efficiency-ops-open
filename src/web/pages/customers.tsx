import { useState } from "react";
import { baseApi } from "../base-api.ts";
import { Empty, LinkButton, Loaded, Page, Row, Rows, Search } from "../kit/index.ts";

export function CustomersPage() {
  const [wanted, setWanted] = useState("");
  const reading = baseApi.useQuery("customers", {});
  const addCustomer = (
    <LinkButton to="customers/new" look="main">
      Add a customer
    </LinkButton>
  );
  return (
    <Page title="Customers" actions={addCustomer}>
      <Loaded from={reading}>
        {(customers) => {
          if (customers.length === 0) {
            return <Empty>No customers yet. Add the first one to start a job for them.</Empty>;
          }
          const shown = customers.filter(({ name, contact, phone, address }) =>
            [name, contact, phone, address].join(" ").toLowerCase().includes(wanted.toLowerCase()),
          );
          return (
            <>
              <Search
                label="Search by name, phone or address"
                value={wanted}
                onChange={setWanted}
              />
              {shown.length > 0 ? (
                <Rows of={shown} keyOf={({ id }) => id}>
                  {({ id, name, contact, phone }) => (
                    <Row
                      to={`customers/${id}`}
                      title={name}
                      about={[contact, phone].filter(Boolean).join(", ")}
                    />
                  )}
                </Rows>
              ) : (
                <Empty>No customer matches "{wanted}".</Empty>
              )}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}
