import { defineModule } from "../../core/contract.ts";
import { actions } from "./actions.ts";
import { lists, offers } from "./links.ts";
import { queries } from "./queries.ts";
import { sample } from "./sample.ts";
import { invoices } from "./schema.ts";

export default defineModule({ schema: invoices, queries, actions, offers, lists, sample });
