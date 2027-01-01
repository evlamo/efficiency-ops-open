import { defineModule } from "../../core/contract.ts";
import { actions } from "./actions.ts";
import { lists, offers } from "./links.ts";
import { queries } from "./queries.ts";
import { sample } from "./sample.ts";
import { approvals } from "./schema.ts";

export default defineModule({
  schema: approvals,
  queries,
  actions,
  offers,
  lists,
  sample,
  fills: {
    requests: (_, { currency }) => ({
      values: { currency },
      history: `Kept the currency in Settings today: ${currency}`,
    }),
  },
});
