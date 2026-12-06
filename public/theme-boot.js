// Runs before first paint (an external file: MV3 pages forbid inline scripts) so the saved theme never flashes.
(function () {
  try {
    var p = localStorage.getItem('branchoff:theme') || 'system';
    var d = matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = p === 'system' ? (d ? 'dark' : 'light') : p;
  } catch (e) { document.documentElement.dataset.theme = 'dark'; }
})();
