import { CircleCheckBig } from "lucide-react";
import { defineScreens } from "../../web/screens.ts";
import { approvals } from "./schema.ts";
import { RequestPage } from "./ui/request.tsx";
import { RequestForm } from "./ui/request-form.tsx";
import { RequestsPage } from "./ui/requests.tsx";

export default defineScreens({
  schema: approvals,
  icon: CircleCheckBig,
  pages: { "": RequestsPage, new: RequestForm, ":id": RequestPage },
});
