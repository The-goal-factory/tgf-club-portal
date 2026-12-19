/** The Goal Factory wordmark (gold), used in the sidebar and on the sign-in pages. */
export function BrandLogo({ width = 180, caption }: { width?: number; caption?: string }) {
  return (
    <div className="brand">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/tgf-logo.png" alt="The Goal Factory" width={width} height={Math.round(width * 0.272)} />
      {caption && <span>{caption}</span>}
    </div>
  );
}
