/* Picks a customer, job or person. A new customer can be added without leaving the form. */
import { useState } from "react";
import { base } from "../../core/base/schema.ts";
import { customerInput } from "../../core/base/tables.ts";
import type { Field } from "../../core/fields.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import { wantsForm } from "../kept.ts";
import { Button } from "./button.tsx";
import type { InputProps } from "./control.tsx";
import { Dialog } from "./dialog.tsx";
import { Form } from "./form.tsx";

interface PickerProps {
  field: Field;
  value: string;
  onChange(id: string): void;
  input: InputProps;
}

export function SharedPicker({ field, value, onChange, input }: PickerProps) {
  const { can } = useApp();
  const [adding, setAdding] = useState(
    () =>
      field.to === "customers" &&
      wantsForm(Object.keys(customerInput), ["Add customer", undefined]),
  );
  // A finished job is only offered in a form that already starts with it.
  const [first] = useState(value);
  const { data, error } = baseApi.useQuery("choices", {
    kind: field.to ?? "customers",
    keep: first || null,
  });
  const addCustomer = baseApi.useAction("addCustomer", "Customer added");
  const choices = data ?? [];
  // Someone who no longer works here is not offered either, but a record keeps them.
  const isMissing = data !== undefined && value !== "" && !choices.some(({ id }) => id === value);

  return (
    <>
      <select {...input} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{data || error ? "Pick one" : "Loading"}</option>
        {isMissing && <option value={value}>Keep the current one</option>}
        {choices.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      {error && <p className="problem">The list could not be loaded. Try again in a moment.</p>}
      {field.to === "customers" && can(base, "customers") && (
        <button type="button" className="link small beside-label" onClick={() => setAdding(true)}>
          Add a customer
        </button>
      )}
      {adding && (
        <Dialog title="Add a customer" onClose={() => setAdding(false)}>
          <Form
            shape={customerInput}
            action={addCustomer}
            submit="Add customer"
            onDone={({ id }) => {
              onChange(id);
              setAdding(false);
            }}
            cancel={<Button onClick={() => setAdding(false)}>Cancel</Button>}
          />
        </Dialog>
      )}
    </>
  );
}
