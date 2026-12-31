import { useLayoutEffect } from 'react';

export default function useRevealActiveLink(navRef, pathname) {
  useLayoutEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector('[aria-current="page"]');
    if (!active) return;
    let mounted = true;

    function reveal() {
      if (!mounted || nav.scrollWidth <= nav.clientWidth) return;
      const frame = nav.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      const left = frame.left + nav.clientLeft;
      const right = left + nav.clientWidth;
      if (item.left < left || item.right > right) {
        nav.scrollLeft += item.left - left - (nav.clientWidth - item.width) / 2;
      }
    }

    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    nav.querySelectorAll('a').forEach((link) => observer.observe(link));
    window.addEventListener('resize', reveal);
    document.fonts.ready.then(reveal);
    return () => {
      mounted = false;
      observer.disconnect();
      window.removeEventListener('resize', reveal);
    };
  }, [navRef, pathname]);
}
