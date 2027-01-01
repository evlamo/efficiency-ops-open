import { defineModule, type Fills } from "../../core/contract.ts";
import { keptNow, senderOf } from "../../core/sender.ts";
import { actions } from "./actions.ts";
import { lists, on } from "./links.ts";
import { queries, recipient } from "./queries.ts";
import { sample } from "./sample.ts";
import { pipeline } from "./schema.ts";

/** An earlier update may already have kept the sender. Never replace it. */
const fills: Fills<typeof pipeline> = {
  deals: (deal, company, settings, customer) => {
    if (!deal.sentOn || deal.stage === "new" || deal.quoteTitle) return null;
    const to = recipient(deal.title, customer(deal.customerId));
    const history = `Kept today's title and recipient: ${to.quoteTitle}, ${to.toName}`;
    if (deal.fromName) return { values: to, history };
    return {
      values: { ...to, ...senderOf(company), taxName: company.taxName, terms: settings.quoteTerms },
      history: `${keptNow("company details, tax name, terms and currency", company)}. ${history}`,
    };
  },
};

export default defineModule({ schema: pipeline, queries, actions, lists, on, sample, fills });
