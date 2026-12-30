import { type ReactNode, useEffect } from "react";
import type { Brand } from "../../core/account.ts";
import { Card } from "../kit/index.ts";
import { Mark } from "../mark.tsx";
import { PRODUCT } from "../product.ts";

interface GatePageProps {
  brand: Brand | null;
  title: string;
  about?: ReactNode;
  children: ReactNode;
}

/** One card in the middle, for the pages people see before they are signed in. */
export function GatePage({ brand, title, about, children }: GatePageProps) {
  const name = brand?.tabTitle || brand?.name || PRODUCT;
  useEffect(() => {
    document.title = `${title} - ${name}`;
  }, [title, name]);
  return (
    <main className="gate">
      <div className="brand">{brand ? <Mark brand={brand} /> : PRODUCT}</div>
      <Card>
        <div className="stack">
          <h1>{title}</h1>
          {about && <p className="soft">{about}</p>}
          {children}
        </div>
      </Card>
    </main>
  );
}
