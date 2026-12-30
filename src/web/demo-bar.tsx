/* Always on top of the demo: view as someone else, choose modules, reset. */
import { useState } from "react";
import { useApp } from "./app-context.ts";
import type { DemoControls } from "./client.ts";
import { useData } from "./data.tsx";
import { Button, Dialog, Rows } from "./kit/index.ts";
import { ModuleSwitch } from "./module-switch.tsx";
import { go } from "./router.ts";
import { allScreens } from "./screens.ts";

export function DemoBar() {
  const { demo } = useData().client;
  return demo ? <Bar demo={demo} /> : null;
}

const USUAL = "Demo with a made-up company. Your changes stay in this browser.";

function problemOf(demo: DemoControls): string | null {
  if (!demo.saves)
    return "Demo. Your browser does not save changes, so they are lost when you leave this page.";
  if (demo.startedOver)
    return "This demo was updated and started over. What you changed before is gone.";
  if (demo.isOld) return "Demo. Its dates are more than a week old. Reset the demo to update them.";
  return null;
}

function Bar({ demo }: { demo: DemoControls }) {
  const { say } = useData();
  const [asking, setAsking] = useState<"modules" | "reset" | null>(null);
  const close = () => setAsking(null);
  const problem = problemOf(demo);

  return (
    <section className="demo-bar" aria-label="Demo">
      <p className={problem ? undefined : "usual"}>{problem ?? USUAL}</p>
      <label>
        <span>View as</span>
        <select
          value={demo.personId}
          onChange={(event) => {
            demo.switchPerson(event.target.value);
            go("");
          }}
        >
          {demo.people.map(({ id, name, role }) => (
            <option key={id} value={id}>
              {name}, {role.toLowerCase()}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="link" onClick={() => setAsking("modules")}>
        Choose modules
      </button>
      <button type="button" className="link" onClick={() => setAsking("reset")}>
        Reset demo
      </button>
      {asking === "modules" && (
        <Dialog title="Choose modules" onClose={close}>
          <div className="stack">
            <p className="soft">
              Turn one off and see the menu, Today and the job pages change. Nothing is deleted.
            </p>
            <DemoModules demo={demo} />
            <div className="actions">
              <Button look="main" onClick={close}>
                Done
              </Button>
            </div>
          </div>
        </Dialog>
      )}
      {asking === "reset" && (
        <Dialog title="Reset demo?" onClose={close}>
          <div className="stack">
            <p>This puts the made-up company back the way it was. Your changes will be lost.</p>
            <div className="actions">
              <Button
                look="danger"
                onClick={async () => {
                  const isDone = demo.reset();
                  close();
                  go("");
                  if (await isDone) say("Demo reset");
                }}
              >
                Reset demo
              </Button>
              <Button onClick={close}>Keep my changes</Button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function DemoModules({ demo }: { demo: DemoControls }) {
  const { isOn } = useApp();
  return (
    <Rows of={allScreens} keyOf={({ schema }) => schema.id}>
      {({ schema }) => (
        <ModuleSwitch
          schema={schema}
          on={isOn(schema.id)}
          onChange={(on) => demo.setModule(schema.id, on)}
        />
      )}
    </Rows>
  );
}
