/* The frame around every screen, and which screen to show. */
import { useEffect, useState } from "react";
import { base } from "../core/base/schema.ts";
import { AppContext, type App as AppFacts, useApp } from "./app-context.ts";
import { baseApi } from "./base-api.ts";
import { applyBrand } from "./brand.ts";
import { useData, useMinute } from "./data.tsx";
import { DemoBar } from "./demo-bar.tsx";
import { sessionOf } from "./kept.ts";
import { SaveNews } from "./kit/feedback.tsx";
import { Behind, Empty, LinkButton, Loaded, Page } from "./kit/index.ts";
import { Menu } from "./menu.tsx";
import { basePages } from "./pages/index.ts";
import { matchPage, useRoute } from "./router.ts";
import { allScreens } from "./screens.ts";

export function App() {
  const start = baseApi.useQuery("start", {});
  // Kept while it is read again after a change, so the page does not blink.
  const [facts, setFacts] = useState<AppFacts | null>(null);
  const { data } = start;
  const { shownTo } = useData();
  useEffect(() => {
    if (!data) return;
    applyBrand(data.company);
    sessionOf(data.person.id);
    shownTo.current = data.person.id;
    setFacts(data);
  }, [data, shownTo]);

  if (!facts) return <Loaded from={start}>{() => null}</Loaded>;
  return (
    <AppContext value={facts}>
      <DemoBar />
      <Frame key={facts.person.id} />
    </AppContext>
  );
}

function Frame() {
  const { path, params } = useRoute();
  const [visit, revisit] = useState(0);
  useMinute();
  // Start each page at the top, with the keyboard inside it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs because the path changed
  useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById("page")?.focus({ preventScroll: true });
  }, [path]);

  return (
    <div className="app">
      <button
        type="button"
        className="skip"
        onClick={() => document.getElementById("page")?.focus()}
      >
        Skip to main content
      </button>
      <Menu path={path} />
      <div className="workspace">
        <SaveNews reopen={() => revisit((n) => n + 1)} />
        <main id="page" tabIndex={-1}>
          <Screen key={`${visit}:${path}`} path={path} params={params} />
          <Behind />
        </main>
      </div>
    </div>
  );
}

function Screen({ path, params }: { path: string; params: URLSearchParams }) {
  const { isOn, can } = useApp();
  const [first = "", ...rest] = path.split("/");
  const module = allScreens.find(({ schema }) => schema.id === first);
  if (module && !isOn(first)) return <TurnedOff name={module.schema.name} />;

  const part = basePages[first];
  const pages = part ? can(base, part.permission) && part.pages : null;
  const modulePages = module && can(module.schema, "see") && module.pages;
  const found = matchPage(pages || modulePages || {}, rest.join("/"));
  return found ? <found.page id={found.id} params={params} /> : <NotFound />;
}

function TurnedOff({ name }: { name: string }) {
  const { can } = useApp();
  const mayTurnOn = can(base, "settings");
  return (
    <Page title={`${name} is turned off`} narrow>
      <Empty action={mayTurnOn && <LinkButton to="settings/modules">Choose modules</LinkButton>}>
        Its records are kept and come back when {mayTurnOn ? "you turn" : "an owner turns"} it on
        again.
      </Empty>
    </Page>
  );
}

function NotFound() {
  return (
    <Page title="Page not found" narrow>
      <Empty action={<LinkButton to="">Go to Today</LinkButton>}>
        This page does not exist, or your role cannot open it.
      </Empty>
    </Page>
  );
}
