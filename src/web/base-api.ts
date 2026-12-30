import type baseModule from "../core/base/module.ts";
import { moduleApi } from "./data.tsx";

export const baseApi = moduleApi<typeof baseModule>("base");
