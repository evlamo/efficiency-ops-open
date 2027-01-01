/* Always on top of the demo: what this is and where to get it, view as someone else, choose modules, reset. */
import { useState } from "react";
import { useApp } from "./app-context.ts";
import type { DemoControls } from "./client.ts";
import { useData } from "./data.tsx";
import { forgetTyped } from "./kept.ts";
import { Button, Dialog, Rows } from "./kit/index.ts";
import { ModuleSwitch } from "./module-switch.tsx";
import { PRODUCT } from "./product.ts";
import { go } from "./router.ts";
import { allScreens } from "./screens.ts";

export function DemoBar() {
  const { demo } = useData().client;
  // Asked in this way, the build for a company's own server does not even contain the bar.
  return import.meta.env.MODE === "demo" && demo ? <Bar demo={demo} /> : null;
}

const CODE = "https://github.com/evlamo/efficiency-ops-open";

function problemOf(demo: DemoControls): string | null {
  if (!demo.saves)
    return "Demo. Your browser does not save changes, so they are lost when you leave this page.";
  if (demo.startedOver)
    return "This demo was updated and started over, so what you changed before is gone.";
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
      <p>
        {PRODUCT} is free, open source office software.{" "}
        {!problem && (
          <>
            Demo with a made-up company.{" "}
            <span className="more">Your changes stay in this browser. </span>
          </>
        )}
        <a href={CODE}>Get it on GitHub</a>
      </p>
      {problem && <p>{problem}</p>}
      <label>
        <span>View as</span>
        <select
          value={demo.personId}
          onChange={(event) => {
            demo.switchPerson(event.target.value);
            // At once: a form can be opened before the page knows who is looking now.
            forgetTyped();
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
                  forgetTyped();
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
