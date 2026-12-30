import { useEffect, useRef, useState } from "react";
import { ref } from "../../../core/fields.ts";
import { useApp } from "../../../web/app-context.ts";
import { Form, LinkButton, Loaded, Notice, Page } from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { hoursText } from "../rules.ts";
import { entryInput, time } from "../schema.ts";
import { timeApi } from "./api.ts";
import { FromVisits } from "./from-visits.tsx";
import { HOURS } from "./time-page.tsx";

const officeInput = { personId: ref("Who", "people"), ...entryInput };

export function HoursForm({ id, params }: PageProps) {
  return id ? <EditHours id={id} /> : <NewHours params={params} />;
}

function NewHours({ params }: { params: URLSearchParams }) {
  const { can, person, today } = useApp();
  const log = timeApi.useAction("log", "Hours logged");
  const page = useRef<HTMLDivElement>(null);
  const [filled, setFilled] = useState<{ times: number; start: object }>({
    times: 0,
    start: {
      jobId: params.get("job") ?? "",
      day: params.get("day") ?? today,
      personId: params.get("person") ?? person.id,
      // Empty on purpose. A number to start from would be logged by anyone who skips the field.
      hours: "",
    },
  });
  // Filling the form draws it again, so the keyboard goes on to the next step.
  useEffect(() => {
    if (filled.times > 0) page.current?.querySelector<HTMLElement>("[type=submit]")?.focus();
  }, [filled]);

  return (
    <Page title="Log hours" back={{ to: HOURS, label: "Hours" }} narrow>
      <div ref={page}>
        <Form
          key={filled.times}
          shape={can(time, "approve") ? officeInput : entryInput}
          start={filled.start}
          action={log}
          submit="Log hours"
          summary={(typed) => (
            <FromVisits
              day={String(typed.day)}
              personId={String(typed.personId ?? person.id)}
              onPick={(visit) =>
                setFilled({
                  times: filled.times + 1,
                  start: { ...filled.start, ...typed, ...visit },
                })
              }
            />
          )}
          cancel={<LinkButton to={HOURS}>Cancel</LinkButton>}
          onDone={({ id }) => goInstead(`time/${id}`)}
        />
      </div>
    </Page>
  );
}

function EditHours({ id }: { id: string }) {
  const save = timeApi.useAction("edit", "Hours saved");
  const reading = timeApi.useQuery("entry", { id });
  return (
    <Loaded from={reading}>
      {({ entry }) => (
        <Page
          title="Edit hours"
          back={{ to: `time/${id}`, label: `${entry.personName}, ${hoursText(entry.hours)}` }}
          about={entry.reason}
          narrow
        >
          {entry.whyNotChange ? (
            <Notice tone="neutral">{entry.whyNotChange}</Notice>
          ) : (
            <Form
              shape={entryInput}
              start={entry}
              also={{ id, version: entry.version }}
              action={save}
              submit="Save"
              cancel={<LinkButton to={`time/${id}`}>Cancel</LinkButton>}
              onDone={() => goInstead(`time/${id}`)}
            />
          )}
        </Page>
      )}
    </Loaded>
  );
}
