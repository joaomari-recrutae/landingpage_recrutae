/* Search and pagination for the links rendered by the server. */
(() => {
  const normalize = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function boot() {
    const rows = [...document.querySelectorAll('.blog-post-list .blog-post-row')];
    if (!rows.length) return;
    const input = document.getElementById('blogSearchInput');
    const more = document.getElementById('verMaisContainer');
    const button = document.getElementById('verMaisBtn');
    const empty = document.getElementById('noResultsMessage');
    let expanded = false;

    function filter() {
      const query = normalize(input.value).trim();
      let visible = 0;
      rows.forEach((row, index) => {
        const show = normalize(row.textContent).includes(query) && (!!query || expanded || index < 5);
        row.hidden = !show;
        if (show) visible++;
      });
      more.hidden = !!query || expanded || rows.length <= 5;
      empty.hidden = visible > 0;
    }

    input.disabled = false;
    input.addEventListener('input', filter);
    button.addEventListener('click', () => { expanded = true; filter(); });
    filter();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
