import { Package } from "lucide-react";
import { defineScreens } from "../../web/screens.ts";
import { inventory } from "./schema.ts";
import { officeOnly } from "./ui/office.tsx";
import { OrderForm } from "./ui/order-form.tsx";
import { OrdersPage } from "./ui/orders.tsx";
import { PartForm } from "./ui/part-form.tsx";
import { PartsPage } from "./ui/parts.tsx";
import { RecordPage } from "./ui/record.tsx";
import { UseForm } from "./ui/use-form.tsx";

export default defineScreens({
  schema: inventory,
  icon: Package,
  pages: {
    "": PartsPage,
    new: officeOnly(PartForm),
    use: UseForm,
    orders: officeOnly(OrdersPage),
    order: officeOnly(OrderForm),
    ":id": RecordPage,
    ":id/edit": officeOnly(PartForm),
  },
});
