import { useState } from "react";
import { personInput } from "../../core/base/tables.ts";
import type { Person } from "../../core/contract.ts";
import { flag } from "../../core/fields.ts";
import { ROLE_NAMES } from "../../core/roles.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import type { AccountControls } from "../client.ts";
import { useData } from "../data.tsx";
import { AskButton, Badge, Button, Dialog, Loaded, Row, Rows } from "../kit/index.ts";
import { SettingsPage } from "./settings-page.tsx";

const editInput = {
  ...personInput,
  active: flag("Has access", true, "Turn off when someone leaves. Their work stays."),
};

export function PeoplePage() {
  const { client } = useData();
  const add = baseApi.useAction("addPerson", "Person added");
  const reading = baseApi.useQuery("people", {});
  return (
    <SettingsPage tab="people">
      <Loaded from={reading}>
        {(people) => (
          <>
            <Rows of={people} keyOf={({ id }) => id}>
              {(person) => (
                <Row
                  title={person.name}
                  about={`${ROLE_NAMES[person.role]}, ${person.email}`}
                  state={!person.active && <Badge tone="neutral">No access</Badge>}
                  end={<PersonActions person={person} account={client.account} />}
                />
              )}
            </Rows>
            <div className="actions">
              <AskButton
                label="Add a person"
                look="main"
                shape={personInput}
                action={add}
                submit="Add person"
              />
            </div>
          </>
        )}
      </Loaded>
    </SettingsPage>
  );
}

function EditPerson({ person }: { person: Person }) {
  const edit = baseApi.useAction("editPerson", "Person saved");
  return (
    <AskButton
      label="Edit"
      title={`Edit ${person.name}`}
      shape={editInput}
      start={person}
      also={{ id: person.id, version: person.version }}
      action={edit}
      submit="Save"
    />
  );
}

function PersonActions({ person, account }: { person: Person; account?: AccountControls }) {
  const { person: me } = useApp();
  return (
    <span className="actions">
      {account && person.active && person.id !== me.id && (
        <InviteButton person={person} account={account} />
      )}
      <EditPerson person={person} />
    </span>
  );
}

function InviteButton({ person, account }: { person: Person; account: AccountControls }) {
  const [link, setLink] = useState("");
  const { say } = useData();
  return (
    <>
      <Button
        look="quiet"
        onClick={() => account.inviteLink(person.id).then(setLink, (error) => say(error.message))}
      >
        Sign-in link
      </Button>
      {link && (
        <Dialog title={`Sign-in link for ${person.name}`} onClose={() => setLink("")}>
          <div className="stack">
            <p>
              Send this to {person.name} yourself. It works once, within three days, and lets them
              choose a password. A new link replaces this one.
            </p>
            <input
              className="input"
              aria-label="Link"
              readOnly
              value={link}
              onFocus={(event) => event.target.select()}
            />
            <div className="actions">
              {/* Browsers only offer this over HTTPS and on this computer. */}
              {window.isSecureContext && (
                <Button
                  look="main"
                  onClick={() => navigator.clipboard.writeText(link).then(() => say("Copied"))}
                >
                  Copy the link
                </Button>
              )}
              <Button onClick={() => setLink("")}>Close</Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
