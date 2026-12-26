import { useEffect, type RefObject } from 'react';

const BALLOON_ZONE = '-84% 0px 0px 0px';

export function useBalloonClearance(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const target = ref.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const root = document.documentElement;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) root.dataset.balloon = 'aside';
        else delete root.dataset.balloon;
      },
      { rootMargin: BALLOON_ZONE },
    );
    observer.observe(target);
    return () => {
      observer.disconnect();
      delete root.dataset.balloon;
    };
  }, [ref]);
}
