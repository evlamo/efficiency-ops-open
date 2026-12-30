import { ReceiptText } from "lucide-react";
import { defineScreens } from "../../web/screens.ts";
import { invoices } from "./schema.ts";
import { DraftForm } from "./ui/draft-form.tsx";
import { InvoicePage } from "./ui/invoice.tsx";
import { InvoicesPage } from "./ui/invoices.tsx";
import { NewInvoice } from "./ui/new-invoice.tsx";

export default defineScreens({
  schema: invoices,
  icon: ReceiptText,
  pages: { "": InvoicesPage, new: NewInvoice, ":id": InvoicePage, ":id/edit": DraftForm },
});
