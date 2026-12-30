import { defineModule } from "../../core/contract.ts";
import { actions } from "./actions.ts";
import { lists } from "./links.ts";
import { queries } from "./queries.ts";
import { sample } from "./sample.ts";
import { renewals } from "./schema.ts";

export default defineModule({ schema: renewals, queries, actions, lists, sample });
