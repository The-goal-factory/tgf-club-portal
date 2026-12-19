/** The Goal Factory wordmark: white on dark panels, black on light ones (gold kept for the brand file). */
export function BrandLogo({ width = 180, caption, tone = "black" }: { width?: number; caption?: string; tone?: "white" | "black" | "gold" }) {
  const src = tone === "white" ? "/brand/tgf-logo-white.png" : tone === "gold" ? "/brand/tgf-logo.png" : "/brand/tgf-logo-black.png";
  return (
    <div className="brand">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="The Goal Factory" width={width} height={Math.round(width * 0.272)} />
      {caption && <span>{caption}</span>}
    </div>
  );
}
