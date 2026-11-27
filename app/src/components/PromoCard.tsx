import Link from "next/link";
import { X } from "lucide-react";
import clsx from "clsx";
import { isInternalHref, isSafeCtaHref, type PublicPromo } from "@/lib/promoConfig";

/**
 * The promo card itself (used by the Home overlay and by the admin preview). Cyan-purple (the app's own gradient) by default, or the
 * admin's background image under a dark scrim so the text always stays readable. Presentational only.
 */
export function PromoCard({ promo, onClose, onCta }: { promo: PublicPromo; onClose?: () => void; onCta?: () => void }) {
  const image = promo.bgMode === "image" && promo.bgImageUrl && isSafeCtaHref(promo.bgImageUrl) ? promo.bgImageUrl : null;
  const cta = promo.ctaLabel && promo.ctaHref && isSafeCtaHref(promo.ctaHref) ? promo : null;
  const ctaClass = "inline-block rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-[#0B1020] shadow-lg transition-opacity hover:opacity-90";

  return (
    <div
      className={clsx("relative overflow-hidden rounded-[2rem] text-white shadow-2xl", !image && "bg-gradient-to-br from-vlite-cyan to-vlite-purple")}
      style={image ? { backgroundImage: `url("${image}")`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}
    >
      {image && <div className="absolute inset-0 bg-black/50" aria-hidden />}
      <div className="relative px-6 pt-12 pb-8 text-center">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3 right-3 h-9 w-9 rounded-full flex items-center justify-center bg-black/20 hover:bg-black/30 transition-colors"
          >
            <X size={18} />
          </button>
        )}
        <h2 className="font-display text-2xl font-semibold leading-tight">{promo.title}</h2>
        <div className="mx-auto mt-4 h-px w-16 bg-white/60" aria-hidden />
        {promo.body && <p className="mt-4 text-sm leading-relaxed text-white/90">{promo.body}</p>}
        {cta && (
          <div className="mt-6">
            {isInternalHref(cta.ctaHref) ? (
              <Link href={cta.ctaHref} onClick={onCta} className={ctaClass}>
                {cta.ctaLabel}
              </Link>
            ) : (
              <a href={cta.ctaHref} target="_blank" rel="noopener noreferrer" onClick={onCta} className={ctaClass}>
                {cta.ctaLabel}
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
