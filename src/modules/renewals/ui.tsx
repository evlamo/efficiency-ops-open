import { CalendarClock } from "lucide-react";
import { defineScreens } from "../../web/screens.ts";
import { renewals } from "./schema.ts";
import { ContractPage } from "./ui/contract.tsx";
import { ContractForm } from "./ui/contract-form.tsx";
import { ContractsPage } from "./ui/contracts.tsx";

export default defineScreens({
  schema: renewals,
  icon: CalendarClock,
  pages: { "": ContractsPage, new: ContractForm, ":id": ContractPage, ":id/edit": ContractForm },
});
