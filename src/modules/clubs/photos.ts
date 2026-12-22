/**
 * Team photo shown on a club's dashboards, by club slug. Clubs without their own photo use the
 * TGF default (Santa Cruz FC in TGF kits). Add a file under public/clubs/photos and a line here.
 */
const PHOTOS: Record<string, { src: string; position: string }> = {
  "inter-detroit": { src: "/clubs/photos/inter-detroit.jpg", position: "50% 40%" },
  "somerville-united": { src: "/clubs/photos/somerville-united.jpg", position: "60% 35%" },
  "athletic-dfw": { src: "/clubs/photos/athletic-dfw.jpg", position: "60% 45%" },
  pinnacle: { src: "/clubs/photos/pinnacle.jpg", position: "50% 20%" },
};
const DEFAULT = { src: "/brand/login-photo.jpg", position: "35% 30%" };

export function clubPhoto(slug: string | null | undefined) {
  return (slug && PHOTOS[slug]) || DEFAULT;
}
