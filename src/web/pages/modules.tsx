import type { SchemaFacts } from "../../core/contract.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import type { Typed } from "../data.tsx";
import { AskButton, Loaded, ProblemNotice, Rows } from "../kit/index.ts";
import { ModuleSwitch } from "../module-switch.tsx";
import { allScreens } from "../screens.ts";
import { SettingsPage } from "./settings-page.tsx";

export function ModulesPage() {
  const { isOn } = useApp();
  const setModule = baseApi.useAction("setModule", "Modules changed");
  const reading = baseApi.useQuery("moduleSettings", {});
  return (
    <SettingsPage tab="modules">
      <p className="soft">
        Turning a module off takes it out of the menu, Today and the job pages. Its records are
        kept.
      </p>
      <ProblemNotice of={[setModule]} />
      <Loaded from={reading}>
        {(saved) => (
          <Rows of={allScreens} keyOf={({ schema }) => schema.id}>
            {({ schema }) => (
              <ModuleSwitch
                schema={schema}
                on={isOn(schema.id)}
                onChange={(on) => setModule.run({ id: schema.id, on })}
              >
                {isOn(schema.id) && <ModuleSettings schema={schema} saved={saved[schema.id]} />}
              </ModuleSwitch>
            )}
          </Rows>
        )}
      </Loaded>
    </SettingsPage>
  );
}

interface ModuleSettingsProps {
  schema: SchemaFacts;
  saved?: { settings: object; version: number };
}

function ModuleSettings({ schema, saved }: ModuleSettingsProps) {
  const save = baseApi.useAction("saveModuleSettings", "Saved");
  if (!saved || Object.keys(schema.settings).length === 0) return null;
  const action = {
    ...save,
    run: ({ version, id, ...values }: Record<string, unknown>, ...typed: Typed) =>
      save.run({ id: String(id), version: Number(version), values }, ...typed),
  };
  return (
    <AskButton
      label="Settings"
      title={`${schema.name} settings`}
      look="quiet"
      shape={schema.settings}
      start={saved.settings}
      also={{ version: saved.version, id: schema.id }}
      action={action}
      submit="Save"
    />
  );
}
