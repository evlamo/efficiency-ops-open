import { Wallet } from "lucide-react";
import { defineScreens } from "../../web/screens.ts";
import { expenses } from "./schema.ts";
import { CostPage } from "./ui/cost.tsx";
import { CostForm } from "./ui/cost-form.tsx";
import { CostsPage } from "./ui/costs.tsx";
import { PayBackPage } from "./ui/payback.tsx";

export default defineScreens({
  schema: expenses,
  icon: Wallet,
  pages: { "": CostsPage, new: CostForm, payback: PayBackPage, ":id": CostPage },
});
