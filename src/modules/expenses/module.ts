import { defineModule } from "../../core/contract.ts";
import { actions } from "./actions.ts";
import { lists, on } from "./links.ts";
import { queries } from "./queries.ts";
import { sample } from "./sample.ts";
import { expenses } from "./schema.ts";

export default defineModule({ schema: expenses, queries, actions, lists, on, sample });
