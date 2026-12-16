/** Result banner after a form action, driven by ?ok=…, ?error=… (and ?invite=… for invitations). */
const OK_MESSAGES: Record<string, string> = {
  club_created: "Club created. Now add a season and its teams.",
  club_saved: "Club details saved.",
  season_created: "Season added.",
  season_current: "Current season updated.",
  team_created: "Team added.",
  product_added: "Product added to the club catalog with its sizes.",
  product_saved: "Product saved.",
  player_added: "Player added to the roster.",
  player_saved: "Player saved.",
  player_removed: "Player removed from the roster. Past orders keep their name and number.",
  players_imported: "Players imported.",
  member_removed: "Access removed. The person can no longer see this club or team.",
};

export function Notice({ ok, error, count }: { ok?: string; error?: string; count?: string }) {
  if (error) {
    return (
      <p className="alert" role="alert">
        {error}
      </p>
    );
  }
  if (ok === "players_imported" && count) {
    return (
      <p className="card" role="status">
        {count} {count === "1" ? "player" : "players"} imported.
      </p>
    );
  }
  if (ok && OK_MESSAGES[ok]) {
    return (
      <p className="card" role="status">
        {OK_MESSAGES[ok]}
      </p>
    );
  }
  return null;
}
