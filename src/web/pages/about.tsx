import { Card, Page, Row, Rows, Section } from "../kit/index.ts";
import { PRODUCT } from "../product.ts";

const USED = [
  { name: "React", license: "MIT", by: "Meta Platforms, Inc. and affiliates" },
  { name: "Lucide icons", license: "ISC and MIT", by: "Lucide Icons and Contributors, Cole Bemis" },
  {
    name: "Instrument Sans",
    license: "SIL Open Font License 1.1",
    by: "The Instrument Sans Project Authors",
  },
];

export function AboutPage() {
  return (
    <Page title="About" narrow>
      <Card>
        <p>
          This is {PRODUCT}: free software for running a small company, made of modules you turn on
          and off.
        </p>
        <p className="soft">
          It is new, and no real company has used it yet. Its security has not been checked by an
          outside expert. Keep backups.
        </p>
      </Card>
      <Section title="License">
        <Card>
          <p>
            MIT License. Copyright (c) 2026 Evan LaMontagne. You may use, change and share it,
            including at work, as long as the license text stays with it. It comes without any
            warranty.
          </p>
        </Card>
      </Section>
      <Section title="Built with">
        <Rows of={USED} keyOf={({ name }) => name}>
          {({ name, license, by }) => <Row title={name} about={`${license}. ${by}`} />}
        </Rows>
        <p>
          <a href="licenses.txt">Full license texts</a>
        </p>
      </Section>
    </Page>
  );
}
