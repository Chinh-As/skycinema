(function () {
  var mode = 'day';
  try {
    var saved = localStorage.getItem('skycinema.sky-mode');
    if (saved === 'night' || saved === 'dusk') mode = 'night';
  } catch {
    mode = 'day';
  }
  document.documentElement.setAttribute('data-sky', mode);
  if (location.pathname === '/') {
    var wide = window.matchMedia('(min-width: 768px)').matches;
    var base = '/images/hero/hero-' + mode;
    var link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.setAttribute('fetchpriority', 'high');
    link.setAttribute('imagesizes', '100vw');
    link.setAttribute(
      'imagesrcset',
      wide
        ? base +
            '-desktop-1280.webp 1280w, ' +
            base +
            '-desktop-1920.webp 1920w, ' +
            base +
            '-desktop-2560.webp 2560w'
        : base + '-mobile-720.webp 720w, ' + base + '-mobile-1086.webp 1086w',
    );
    document.head.appendChild(link);
  }
})();
