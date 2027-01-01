import { defineModule, type Fills } from "../../core/contract.ts";
import { keptNow, senderOf } from "../../core/sender.ts";
import { actions } from "./actions.ts";
import { lists, offers } from "./links.ts";
import { queries } from "./queries.ts";
import { sample } from "./sample.ts";
import { type Invoice, invoices } from "./schema.ts";

/** Invoices sent before they kept their own sender get the one of the day of the upgrade. */
const fills: Fills<typeof invoices> = {
  invoices: ({ state }: Invoice, company) =>
    state === "draft"
      ? null
      : { values: senderOf(company), history: keptNow("company details and currency", company) },
};

export default defineModule({ schema: invoices, queries, actions, offers, lists, sample, fills });
