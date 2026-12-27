import { SkyCloud } from '../../../components/sky/sky-cloud';

export function CloudStrip() {
  return (
    <div
      aria-hidden="true"
      className="cloud-strip pointer-events-none absolute inset-x-0 -bottom-14 -z-10 hidden h-32 overflow-hidden opacity-80 lg:block"
    >
      <SkyCloud cloud={2} className="-top-6 -left-[6%] w-[44%]" />
      <SkyCloud cloud={3} className="top-0 left-[28%] w-[40%]" />
      <SkyCloud cloud={1} className="-top-8 -right-[5%] w-[46%]" />
    </div>
  );
}
