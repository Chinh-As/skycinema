import { SkyBand } from '../../../components/sky/sky-band';
import { Skeleton, SkeletonGroup } from '../../../components/ui/skeleton';

export function MovieDetailFallback() {
  return (
    <>
      <SkyBand
        title={
          <>
            <span className="sr-only">Đang tải phim</span>
            <span
              aria-hidden="true"
              className="skeleton inline-block h-11 w-56 rounded-control align-middle"
            />
          </>
        }
      />
      <div className="page-container pt-15 pb-14 md:pt-17">
        <SkeletonGroup
          label="Đang tải thông tin phim"
          className="mt-4 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-x-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-x-9"
        >
          <Skeleton className="aspect-[2/3] rounded-poster" />
          <div className="grid content-start gap-3">
            <Skeleton className="h-6 w-24" />
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-5 w-32" />
            <Skeleton className="mt-4 hidden h-20 w-full max-w-xl lg:block" />
          </div>
        </SkeletonGroup>
      </div>
    </>
  );
}
