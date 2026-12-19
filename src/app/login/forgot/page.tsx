import { requestPasswordReset } from "../actions";
import { BrandLogo } from "@/components/BrandLogo";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const { sent, error } = await searchParams;

  return (
    <main className="login" style={{ gridTemplateColumns: "1fr" }}>
      <section className="form">
        <BrandLogo width={200} />
        <p className="eyebrow">TGF Club Portal</p>
        <h2>Reset your password</h2>
        {sent ? (
          <p className="card" role="status">
            If that email has a portal account, we sent a link to create a new password. Check your inbox and spam folder.
          </p>
        ) : (
          <>
            {error && <p className="alert" role="alert">Enter a valid email.</p>}
            <form action={requestPasswordReset} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <label className="field">
                Email
                <input className="input" name="email" type="email" autoComplete="username" required />
              </label>
              <button className="btn primary" type="submit">Send reset link</button>
            </form>
          </>
        )}
        <a href="/login" style={{ fontSize: 14 }}>Back to sign in</a>
      </section>
    </main>
  );
}
