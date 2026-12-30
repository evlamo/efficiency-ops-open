import { moduleApi } from "../../../web/data.tsx";
import type module from "../module.ts";

export const approvalsApi = moduleApi<typeof module>("approvals");
