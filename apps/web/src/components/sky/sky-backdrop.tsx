import { cn } from '../../lib/utils';
import { useSkyMode } from '../../theme/sky-mode-context';

export function SkyBackdrop({ quiet = false }: { quiet?: boolean }) {
  const { mode } = useSkyMode();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div className="absolute inset-0 bg-linear-to-b from-page-top to-page-bottom" />
      <picture>
        <source
          media="(min-width: 768px)"
          srcSet={`/images/hero/hero-${mode}-desktop-1280.webp`}
        />
        <img
          src={`/images/hero/hero-${mode}-mobile-720.webp`}
          alt=""
          decoding="async"
          fetchPriority="low"
          className="absolute inset-0 size-full scale-110 object-cover opacity-45 blur-2xl"
        />
      </picture>
      {!quiet && (
        <>
          <img
            src="/images/sky/cloud-02.webp"
            alt=""
            decoding="async"
            className="absolute top-[16%] -left-[18%] w-[70%] opacity-45 motion-safe:animate-[backdrop-drift_140s_ease-in-out_infinite_alternate] md:w-[40%]"
          />
          <img
            src="/images/sky/cloud-01.webp"
            alt=""
            decoding="async"
            className="absolute top-[58%] -right-[14%] w-[80%] -scale-x-100 opacity-35 motion-safe:animate-[backdrop-drift_180s_ease-in-out_infinite_alternate-reverse] md:w-[46%]"
          />
        </>
      )}
      <div
        className={cn(
          'absolute inset-0 bg-page-veil',
          quiet && 'bg-background/80',
        )}
      />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,transparent_55%,rgb(16_47_80/0.08)_100%)]" />
    </div>
  );
}
