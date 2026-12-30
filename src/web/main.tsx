import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/kit.css";
import "./styles/app.css";
import "./styles/paper.css";
import { companyInput } from "../core/base/tables.ts";
import { applyAccent } from "./brand.ts";
import type { Client } from "./client.ts";
import { DataProvider } from "./data.tsx";

applyAccent(companyInput.color.initial);
const root = createRoot(document.getElementById("root") as HTMLElement);

function show(client: Client, screens: ReactNode): void {
  root.render(
    <StrictMode>
      <DataProvider client={client}>{screens}</DataProvider>
    </StrictMode>,
  );
}

if (import.meta.env.MODE === "demo") {
  const [{ createDemoClient }, { App }] = await Promise.all([
    import("./demo/client.ts"),
    import("./app.tsx"),
  ]);
  show(createDemoClient(), <App />);
} else {
  const [{ createServerClient }, { Gate }] = await Promise.all([
    import("./server/client.ts"),
    import("./server/gate.tsx"),
  ]);
  show(createServerClient(), <Gate />);
}
