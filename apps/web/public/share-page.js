(function () {
  var KEY = 'skycinema.sky-mode';
  var root = document.documentElement;
  var controls = document.querySelectorAll('[data-sky-control]');
  var switches = document.querySelectorAll('.theme-switch');
  var menu = document.querySelector('.menu');

  function show(mode) {
    root.setAttribute('data-sky', mode);
    switches.forEach(function (button) {
      button.setAttribute('aria-checked', String(mode === 'night'));
    });
  }

  function current() {
    return root.getAttribute('data-sky') === 'night' ? 'night' : 'day';
  }

  function sync() {
    try {
      var saved = localStorage.getItem(KEY);
      show(saved === 'night' || saved === 'dusk' ? 'night' : 'day');
    } catch {
      show(current());
    }
  }

  function toggle() {
    var next = current() === 'night' ? 'day' : 'night';
    show(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      return;
    }
  }

  switches.forEach(function (button) {
    button.addEventListener('click', toggle);
  });
  controls.forEach(function (control) {
    control.hidden = false;
  });
  window.addEventListener('storage', sync);
  window.addEventListener('pageshow', sync);
  sync();

  if (!menu) return;
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || !menu.open) return;
    menu.open = false;
    menu.querySelector('summary').focus();
  });
  document.addEventListener('click', function (event) {
    if (!menu.contains(event.target)) menu.open = false;
  });
})();
