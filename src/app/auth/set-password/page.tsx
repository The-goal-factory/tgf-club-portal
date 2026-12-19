import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { BrandLogo } from "@/components/BrandLogo";

async function setPassword(formData: FormData) {
  "use server";
  const schema = z
    .object({ password: z.string().min(10), confirm: z.string() })
    .refine((v) => v.password === v.confirm);
  const parsed = schema.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) redirect("/auth/set-password?error=1");

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) redirect("/auth/set-password?error=1");
  // Marks the user's pending invitations as accepted (shown as "Active" to club admins and TGF).
  await supabase.rpc("accept_my_invitations");
  redirect("/");
}

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="login" style={{ gridTemplateColumns: "1fr" }}>
      <section className="form">
        <BrandLogo width={200} />
        <p className="eyebrow">TGF Club Portal</p>
        <h2>Create your password</h2>
        {error && (
          <p className="alert" role="alert">
            Use at least 10 characters and type the same password twice.
          </p>
        )}
        <form action={setPassword} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <label className="field">
            New password
            <input className="input" name="password" type="password" autoComplete="new-password" minLength={10} required />
          </label>
          <label className="field">
            Repeat password
            <input className="input" name="confirm" type="password" autoComplete="new-password" minLength={10} required />
          </label>
          <button className="btn primary" type="submit">Save and continue</button>
        </form>
      </section>
    </main>
  );
}
