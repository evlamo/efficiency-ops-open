import { Clock } from "lucide-react";
import { defineScreens } from "../../web/screens.ts";
import { time } from "./schema.ts";
import { ApprovePage } from "./ui/approve.tsx";
import { EntryPage } from "./ui/entry.tsx";
import { HoursForm } from "./ui/hours-form.tsx";
import { StartPage } from "./ui/start.tsx";
import { UnbilledPage } from "./ui/unbilled.tsx";

export default defineScreens({
  schema: time,
  icon: Clock,
  pages: {
    "": StartPage,
    new: HoursForm,
    approve: ApprovePage,
    unbilled: UnbilledPage,
    ":id": EntryPage,
    ":id/edit": HoursForm,
  },
});
