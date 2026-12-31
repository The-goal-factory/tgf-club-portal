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
  order_created: "Draft created with your roster and saved sizes. Check every row, then send it to TGF.",
  order_saved: "Draft saved.",
  order_submitted: "Order sent to The Goal Factory. You'll see its status here.",
  order_to_club: "Order sent to your club admin for approval. It goes to The Goal Factory once they approve it.",
  club_approved: "Order approved and sent to The Goal Factory.",
  club_sent_back: "Order sent back to the coach with your comment.",
  item_added: "Product added for every player.",
  item_removed: "Product removed from the order.",
  order_deleted: "Draft deleted.",
  status_confirmed: "Order approved. Export it for the factory when you're ready.",
  status_payment_pending: "Order approved and payment link sent. The club sees a Pay now button.",
  store_assigned: "Purchase linked to the player. It now counts in the club's Player status.",
  store_dismissed: "Marked as not a player item. It no longer counts per player.",
  status_payment_pending_shopify: "Order approved. Shopify emailed the invoice (products + transaction fee) to the club admin, and the club sees a Pay now button.",
  status_payment_pending_noemail: "Order approved and the Shopify invoice was created, but the email was not sent. Send it from the draft order in Shopify.",
  reordered: "New draft copied from your earlier order at today's prices. Check the sizes (players grow!) and send it.",
  payment_done: "Payment received. The order is confirmed and production has started.",
  status_changes_requested: "Sent back to the coach with your comment.",
  status_rejected: "Order rejected. The coach sees your reason.",
  status_in_production: "Marked as in production.",
  status_quality_control: "Marked as in quality control.",
  status_shipped: "Marked as shipped.",
  status_delivered: "Marked as delivered.",
  admin_sent: "Invitation sent. They become a TGF admin when they create their password.",
  admin_added: "That person already had an account and is now a TGF admin.",
  admin_removed: "TGF admin access removed.",
  logo_saved: "Logo saved. The club sees it on its panel too.",
  logo_removed: "Logo removed. The crest shows the club initials again.",
  quick_created: "Quick order started. Enter how many of each size you need, then send it to TGF.",
  tracking_saved: "Production tracking updated. The club sees it right away.",
  image_saved: "Product image saved.",
  image_removed: "Product image removed.",
  cashback_saved: "Cashback rate saved. Earned amounts are recalculated right away.",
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
  if (ok === "webhooks_retried") {
    return (
      <p className="card" role="status">
        {count && count !== "0" ? `${count} Shopify events processed again.` : "Nothing was waiting to be processed."}
      </p>
    );
  }
  if (ok === "shopify_connected") {
    return (
      <p className="card" role="status">
        Shopify connected. {count && count !== "0" ? `${count} webhooks registered or moved to this portal.` : "All webhooks were already in place."}
      </p>
    );
  }
  if (ok === "store_imported" && count) {
    return (
      <p className="card" role="status">
        Store sales imported: {count} Shopify {count === "1" ? "order" : "orders"} checked. Only products tagged with a
        club&apos;s tag count toward that club.
      </p>
    );
  }
  if (ok === "reordered" && count) {
    return (
      <p className="card" role="status">
        {OK_MESSAGES.reordered} {count} {count === "1" ? "line was" : "lines were"} left out (players no longer on the roster or products no longer offered).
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
