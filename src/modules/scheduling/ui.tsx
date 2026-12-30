import { CalendarDays } from "lucide-react";
import { defineScreens } from "../../web/screens.ts";
import { scheduling } from "./schema.ts";
import { DayPage } from "./ui/day.tsx";
import { StartPage } from "./ui/start.tsx";
import { VisitPage } from "./ui/visit.tsx";
import { VisitForm } from "./ui/visit-form.tsx";

export default defineScreens({
  schema: scheduling,
  icon: CalendarDays,
  pages: {
    "": StartPage,
    day: DayPage,
    new: VisitForm,
    ":id": VisitPage,
    ":id/edit": VisitForm,
  },
});
