import { defineModule } from "../../core/contract.ts";
import { actions } from "./actions.ts";
import { lists, on } from "./links.ts";
import { queries } from "./queries.ts";
import { sample } from "./sample.ts";
import { time } from "./schema.ts";

export default defineModule({ schema: time, queries, actions, lists, on, sample });
