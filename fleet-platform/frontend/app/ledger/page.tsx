import { redirect } from "next/navigation";

/**
 * Legacy `/ledger` route redirected server-side to Billing & Invoices.
 * The operational fuel ledger lives at `/fuel/records`.
 */
export default function LedgerRedirectPage() {
  redirect("/invoices");
}
