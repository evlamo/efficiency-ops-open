import { moduleApi } from "../../../web/data.tsx";
import type module from "../module.ts";

export const pipelineApi = moduleApi<typeof module>("pipeline");
