import type { Metadata } from "next";
import { AddressBookClient } from "@/components/account/address-book-client";

export const metadata: Metadata = {
  title: "Saved addresses — Klarone",
  robots: { index: false, follow: false },
};

export default function AccountAddressesPage() {
  return <AddressBookClient />;
}
