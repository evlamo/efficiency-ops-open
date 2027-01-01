import { defineModule } from "../../core/contract.ts";
import { actions } from "./actions.ts";
import { lists, on } from "./links.ts";
import { queries } from "./queries.ts";
import { sample } from "./sample.ts";
import { inventory } from "./schema.ts";

export default defineModule({
  schema: inventory,
  queries,
  actions,
  lists,
  on,
  sample,
  fills: {
    orders: (_, { currency }) => ({
      values: { currency },
      history: `Kept the currency in Settings today: ${currency}`,
    }),
  },
});
