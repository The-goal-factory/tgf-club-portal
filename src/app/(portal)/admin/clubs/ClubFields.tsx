import type { Club } from "@/modules/clubs/queries";

/** Shared fields for creating and editing a club. Slug and Shopify tag are generated if left empty. */
export function ClubFields({ club }: { club?: Club & { status?: string } }) {
  return (
    <>
      <div className="grid" style={{ alignItems: "end" }}>
        <label className="field">
          Club name
          <input className="input" name="name" required minLength={2} maxLength={80} defaultValue={club?.name} />
        </label>
        <label className="field">
          Short name (crest)
          <input
            className="input"
            name="shortName"
            required
            maxLength={4}
            placeholder="PFC"
            defaultValue={club?.short_name ?? ""}
            style={{ textTransform: "uppercase" }}
          />
        </label>
        <label className="field">
          Club color
          <input className="input" name="color" type="color" defaultValue={club?.color ?? "#B3202A"} style={{ height: 40, padding: 4 }} />
        </label>
        <label className="field">
          Contact email (optional)
          <input className="input" name="contactEmail" type="email" defaultValue={club?.contact_email ?? ""} />
        </label>
        <label className="field">
          Personalization fee (USD per name, 0 = free)
          <input
            className="input"
            name="personalizationFee"
            type="number"
            min="0"
            max="100"
            step="0.01"
            defaultValue={club?.personalization_fee ?? 0}
          />
        </label>
        {club && (
          <label className="field">
            Status
            <select className="input" name="status" defaultValue={club.status ?? "active"}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        )}
      </div>
      <details style={{ marginTop: 12 }}>
        <summary className="muted" style={{ cursor: "pointer", fontSize: 13 }}>
          Advanced: slug and Shopify tag
        </summary>
        <div className="grid" style={{ marginTop: 10 }}>
          <label className="field">
            Slug (leave empty to use the name)
            <input className="input" name="slug" maxLength={60} defaultValue={club?.slug ?? ""} placeholder="panna-fc" />
          </label>
          <label className="field">
            Shopify tag (links parent orders)
            <input
              className="input"
              name="shopifyTag"
              maxLength={80}
              defaultValue={club?.shopify_tag ?? ""}
              placeholder="club:panna-fc"
            />
          </label>
        </div>
      </details>
    </>
  );
}
