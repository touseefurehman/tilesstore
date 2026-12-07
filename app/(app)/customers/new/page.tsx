import Link from "next/link";
import { createCustomer } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { CustomerFields } from "../CustomerFields";

export default function Page() {
  return (
    <>
      <p><Link href="/customers" style={{ color: "var(--mute)" }}>← All customers</Link></p>
      <h1>Add customer</h1>
      <p className="sub">Customers are also saved automatically when you type a new name during a sale.</p>
      <ActionForm action={createCustomer} submit="Add customer" className="card form-narrow"><CustomerFields /></ActionForm>
    </>
  );
}
