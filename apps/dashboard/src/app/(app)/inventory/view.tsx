"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ItemsTab, PurchasingTab, ValuationTab } from "@/components/inventory/other-tabs";
import { StoresTab } from "@/components/inventory/stores-tab";
import { PageHeader, Tabs } from "@/components/ui";
import { useSession } from "@/lib/session";

type Tab = "stores" | "purchasing" | "items" | "valuation";

/** M-12: stores, purchasing, items & components, stock value. */
export function InventoryView() {
  const t = useTranslations("inventory");
  const tNav = useTranslations("nav");
  const { can } = useSession();
  const [tab, setTab] = useState<Tab>("stores");
  const manage = can("inventory.manage");

  return (
    <>
      <PageHeader title={tNav("inventory")} />
      {manage && (
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "stores", label: t("tabs.stores") },
            { id: "purchasing", label: t("tabs.purchasing") },
            { id: "items", label: t("tabs.items") },
            { id: "valuation", label: t("tabs.valuation") },
          ]}
        />
      )}
      {tab === "stores" && <StoresTab />}
      {tab === "purchasing" && manage && <PurchasingTab />}
      {tab === "items" && manage && <ItemsTab />}
      {tab === "valuation" && manage && <ValuationTab />}
    </>
  );
}
