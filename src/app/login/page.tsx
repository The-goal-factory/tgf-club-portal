import { signIn } from "./actions";
import { BrandLogo } from "@/components/BrandLogo";

const ERRORS: Record<string, string> = {
  invalid: "Enter a valid email and a password of at least 8 characters.",
  credentials: "Email or password is incorrect.",
  "no-access": "Your account does not have access to the portal yet. Contact The Goal Factory.",
  link: "That link is invalid or has expired. Ask for a new invitation or reset your password.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;

  return (
    <div className="login">
      <section className="art">
        <BrandLogo width={220} caption="Club Management Portal" tone="white" />
        <div>
          <p className="eyebrow" style={{ color: "var(--gold)" }}>Built to win</p>
          <h1>
            Every team kit, <span style={{ color: "var(--gold)" }}>one place.</span>
          </h1>
        </div>
        <small style={{ color: "#9c917a" }}>www.thegoalfactoryllc.com</small>
      </section>

      <section className="form">
        <div>
          <p className="eyebrow">TGF Club Portal</p>
          <h2>Sign in</h2>
        </div>
        {error && ERRORS[error] && <p className="alert" role="alert">{ERRORS[error]}</p>}
        <form action={signIn} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <input type="hidden" name="next" value={next ?? ""} />
          <label className="field">
            Email
            <input className="input" name="email" type="email" autoComplete="username" required />
          </label>
          <label className="field">
            Password
            <input className="input" name="password" type="password" autoComplete="current-password" required minLength={8} />
          </label>
          <button className="btn primary" type="submit">Sign in</button>
        </form>
        <a href="/login/forgot" style={{ fontSize: 14 }}>Forgot your password?</a>
        <p className="muted" style={{ fontSize: 13 }}>
          Accounts are created by invitation. If you are a coach and don’t have one, ask your club or The Goal Factory.
        </p>
      </section>
    </div>
  );
}
