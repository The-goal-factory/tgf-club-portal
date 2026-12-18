/** A club's crest: its logo when it has one, otherwise its initials on the club colour. */
export function ClubCrest({
  club,
  size = 58,
}: {
  club: { name?: string | null; short_name?: string | null; color?: string | null; logo_url?: string | null } | null;
  size?: number;
}) {
  const box = { width: size, height: size, fontSize: Math.round(size * 0.34) };
  if (club?.logo_url) {
    return (
      <div className="crest crest-logo" style={box}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={club.logo_url} alt={club.name ? `${club.name} logo` : "Club logo"} />
      </div>
    );
  }
  return (
    <div className="crest" style={{ ...box, background: club?.color ?? "#333" }} aria-hidden>
      {club?.short_name ?? "TGF"}
    </div>
  );
}
