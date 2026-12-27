import { Skeleton, SkeletonGroup } from '../../../components/ui/skeleton';

export function MovieDetailFallback() {
  return (
    <div className="page-container pt-3 pb-14 md:pt-4">
      <Skeleton className="my-3 h-5 w-40" />
      <div className="aspect-video sm:aspect-[24/10] lg:hidden" />
      <SkeletonGroup
        label="Đang tải thông tin phim"
        className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-x-6 lg:mt-1 lg:grid-cols-[17rem_minmax(0,26rem)] lg:gap-x-9 xl:grid-cols-[18rem_minmax(0,32rem)]"
      >
        <Skeleton className="-mt-16 aspect-[2/3] rounded-panel sm:-mt-32 lg:mt-0 lg:rounded-[16px]" />
        <div className="grid content-start gap-3 pt-1 lg:pt-0">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-11 w-full max-w-80" />
          <Skeleton className="h-6 w-4/5" />
          <Skeleton className="mt-2 hidden h-28 w-full lg:block" />
          <Skeleton className="mt-2 hidden h-12 w-72 lg:block" />
        </div>
      </SkeletonGroup>
    </div>
  );
}
