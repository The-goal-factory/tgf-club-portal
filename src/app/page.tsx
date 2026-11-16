import { redirect } from "next/navigation";
import { getSession, HOME_BY_ROLE } from "@/modules/auth/session";

export default async function Home() {
  const session = await getSession();
  redirect(session ? HOME_BY_ROLE[session.role] : "/login");
}
