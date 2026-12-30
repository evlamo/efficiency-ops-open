import { moduleApi } from "../../../web/data.tsx";
import type module from "../module.ts";

export const expensesApi = moduleApi<typeof module>("expenses");
