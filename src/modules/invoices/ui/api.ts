import { moduleApi } from "../../../web/data.tsx";
import type module from "../module.ts";

export const invoicesApi = moduleApi<typeof module>("invoices");
