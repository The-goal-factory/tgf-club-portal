/** Result banner after sending an invitation (driven by ?invite=…&msg=… in the URL). */
export function InviteNotice({ invite, msg }: { invite?: string; msg?: string }) {
  if (!invite) return null;
  if (invite === "error") {
    return (
      <p className="alert" role="alert">
        {msg ?? "The invitation could not be sent."}
      </p>
    );
  }
  return (
    <p className="card" role="status">
      {invite === "sent"
        ? "Invitation sent. They will get an email to create their password."
        : "This person already had an account. The new access was added; no email was sent."}
    </p>
  );
}
