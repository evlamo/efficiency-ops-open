import { Handshake } from "lucide-react";
import { defineScreens } from "../../web/screens.ts";
import { pipeline } from "./schema.ts";
import { DealPage } from "./ui/deal.tsx";
import { DealForm } from "./ui/deal-form.tsx";
import { DealsPage } from "./ui/deals.tsx";
import { QuoteForm } from "./ui/quote-form.tsx";

export default defineScreens({
  schema: pipeline,
  icon: Handshake,
  pages: {
    "": DealsPage,
    new: DealForm,
    ":id": DealPage,
    ":id/edit": DealForm,
    ":id/quote": QuoteForm,
  },
});
