import Link from "next/link";
import { getStore } from "@/lib/store";
import { requireUser } from "@/lib/auth";
import { logout } from "@/app/login/actions";
import { Nav } from "@/components/Nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { businessName } = await getStore().getSettings();
  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <Link href="/" className="logo"><img src="/brand/emir-logo-light.png" alt="Emir" /><small>{businessName}</small></Link>
        <Nav role={user.role}>
          <div className="foot">
            <div>Signed in as <b>{user.name}</b>{user.role === "cashier" && <><br /><small>Cashier</small></>}</div>
            <form action={logout}><button className="signout">Sign out</button></form>
          </div>
        </Nav>
      </nav>
      <main>{children}</main>
    </div>
  );
}
