/* Flexible dropdowns — loaded on every portal.
 *
 * <select data-creatable="course">   adds a "Type your own…" option. Choosing it
 *     swaps the dropdown for a text box with the SAME name, so the form submits
 *     whatever the user typed (the server creates the course/category as needed).
 * <select data-searchable>           adds a type-to-search box above the list
 *     that filters its options — handy for long lists of students/teachers.
 */
(function () {
  const isAdminPortal = () => Boolean(document.querySelector('.admin-sidebar'));

  function makeCreatable(sel) {
    const what = sel.getAttribute('data-creatable') || 'value';
    const opt = document.createElement('option');
    opt.value = '__new__';
    opt.textContent = isAdminPortal() ? `Type a new ${what}…` : `➕ Type a new ${what}…`;
    sel.appendChild(opt);

    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:none;gap:6px;align-items:center;';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = sel.className.replace(/\btt-class-sel\b/, '').trim() || 'inp';
    input.placeholder = `Type the ${what} name`;
    input.maxLength = 80;
    input.style.flex = '1';
    input.disabled = true;
    const back = document.createElement('a');
    back.href = '#';
    back.textContent = '↩ list';
    back.title = 'Choose from the list instead';
    back.style.cssText = 'font-size:.74rem;white-space:nowrap;color:var(--purple,#a78bfa);';
    wrap.append(input, back);
    sel.insertAdjacentElement('afterend', wrap);

    let previous = sel.value === '__new__' ? '' : sel.value;
    sel.addEventListener('change', () => {
      if (sel.value !== '__new__') { previous = sel.value; return; }
      input.name = sel.name; input.required = sel.required; input.disabled = false;
      sel.removeAttribute('name'); sel.disabled = true; sel.style.display = 'none';
      wrap.style.display = 'flex'; input.focus();
    });
    back.addEventListener('click', (e) => {
      e.preventDefault();
      sel.name = input.name; sel.disabled = false; sel.style.display = '';
      input.removeAttribute('name'); input.disabled = true; input.value = '';
      wrap.style.display = 'none';
      sel.value = previous; sel.dispatchEvent(new Event('change'));
    });
  }

  function makeSearchable(sel) {
    const box = document.createElement('input');
    box.type = 'search';
    box.className = sel.className.replace(/\btt-class-sel\b/, '').trim() || 'inp';
    box.placeholder = isAdminPortal() ? 'Type to search…' : '🔍 Type to search…';
    box.style.marginBottom = '6px';
    if (isAdminPortal()) {
      box.style.paddingLeft = '34px';
      box.style.backgroundImage = "url('/static/img/admin-icons/analytics.png')";
      box.style.backgroundRepeat = 'no-repeat';
      box.style.backgroundPosition = '9px center';
      box.style.backgroundSize = '20px 20px';
    }
    box.setAttribute('aria-label', 'Filter list');
    sel.insertAdjacentElement('beforebegin', box);
    box.addEventListener('input', () => {
      const q = box.value.trim().toLowerCase();
      Array.from(sel.options).forEach(o => {
        if (o.value === '' || o.value === '__new__') return;   // keep "none"/"type new" choices
        o.hidden = q !== '' && !o.textContent.toLowerCase().includes(q);
      });
    });
    // Enter in the search box shouldn't submit the form.
    box.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
  }

  function init(root) {
    root.querySelectorAll('select[data-searchable]:not([data-flex-ready])').forEach(s => { makeSearchable(s); s.dataset.flexReady = '1'; });
    root.querySelectorAll('select[data-creatable]:not([data-flex-ready-c])').forEach(s => { makeCreatable(s); s.dataset.flexReadyC = '1'; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init(document));
  else init(document);
  window.initFlexSelects = init;
})();
