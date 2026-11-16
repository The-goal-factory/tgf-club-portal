import { redirect } from "next/navigation";
import { Sidebar } from "@/components/Sidebar";
import { getSession } from "@/modules/auth/session";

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
