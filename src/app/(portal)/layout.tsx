import { redirect } from "next/navigation";
import { Sidebar } from "@/components/Sidebar";
import { getSession } from "@/modules/auth/session";

// Every portal page depends on the signed-in user and RLS: never prerender or share cached output.
export const dynamic = "force-dynamic";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login?error=no-access");

  return (
    <div className="app">
      <Sidebar role={session.role} name={session.fullName} />
      <main className="main">{children}</main>
    </div>
  );
}
