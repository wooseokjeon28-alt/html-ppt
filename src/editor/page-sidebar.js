(() => {
  if (!document.body.classList.contains('editor-view') || window.__naiExportRender) return;
  const pages = [...document.querySelectorAll('.document-canvas .page')];
  const list = document.querySelector('#page-thumbnails');
  const select = document.querySelector('#slide-select');
  if (!list || !select) return;
  const sidebar = document.querySelector('.page-sidebar');
  const visible = button => {
    const item = button.getBoundingClientRect(), rail = sidebar?.getBoundingClientRect();
    return !rail || (item.width > 0 && item.height > 0 && item.bottom > rail.top && item.top < rail.bottom && item.right > rail.left && item.left < rail.right);
  };
  const thumbnailObserver = window.IntersectionObserver ? new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting || !visible(entry.target)) return;
      thumbnailObserver.unobserve(entry.target);
      if (!entry.target.querySelector('.page-thumbnail-preview > *')) entry.target.refresh();
    });
  }, { root: sidebar }) : null;
  const items = pages.map((page, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', `페이지 ${index + 1} 선택`);
    button.tabIndex = index ? -1 : 0;
    const preview = document.createElement('div');
    preview.className = 'page-thumbnail-preview';
    const label = document.createElement('span');
    label.textContent = page.dataset.title || `페이지 ${index + 1}`;
    button.append(preview, label);
    button.addEventListener('click', () => { select.value = String(index); select.dispatchEvent(new Event('change', { bubbles: true })); });
    item.append(button); list.append(item);
    button.refresh = () => {
      const slide = page.querySelector('.slide');
      const clone = slide?.cloneNode(true);
      preview.replaceChildren();
      if (!clone) return;
      const sourceNodes = [slide, ...slide.querySelectorAll('*')];
      const cloneNodes = [clone, ...clone.querySelectorAll('*')];
      cloneNodes.forEach((node, index) => {
        const style = getComputedStyle(sourceNodes[index]);
        node.style.cssText = '';
        for (const property of style) node.style.setProperty(property, style.getPropertyValue(property), style.getPropertyPriority(property));
      });
      const ids = new Map(cloneNodes.filter(node => node.id).map(node => [node.id, `nai-thumb-${index}-${node.id}`]));
      const rewrite = value => value.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/g, (match, quote, id) => ids.has(id) ? `url(${quote}#${ids.get(id)}${quote})` : match);
      clone.querySelectorAll('.layout-style-box,.layout-style-marquee,.layout-selection-union,.line-style-hit,.line-style-point,.comment-pin,.comment-marker,.image-style-handle,.image-style-edge,[data-comment-ui]').forEach(node => node.remove());
      [clone, ...clone.querySelectorAll('*')].forEach(node => {
        const selected = node.classList.contains('text-style-active') || node.classList.contains('image-style-active') || node.classList.contains('layout-style-active') || node.getAttribute('data-selected') === 'true';
        if (ids.has(node.id)) node.id = ids.get(node.id);
        node.removeAttribute('contenteditable'); node.removeAttribute('tabindex');
        [...node.attributes].filter(attr => attr.name.startsWith('data-') || attr.name.startsWith('on')).forEach(attr => node.removeAttribute(attr.name));
        [...node.attributes].forEach(attr => {
          if ((attr.name === 'href' || attr.name === 'xlink:href') && attr.value.startsWith('#') && ids.has(attr.value.slice(1))) node.setAttribute(attr.name, `#${ids.get(attr.value.slice(1))}`);
          else if (attr.name === 'aria-labelledby' || attr.name === 'aria-describedby') node.setAttribute(attr.name, attr.value.split(/\s+/).map(id => ids.get(id) || id).join(' '));
        });
        node.style.cssText = rewrite(node.style.cssText);
        if (selected) {
          node.style.setProperty('outline', 'none', 'important'); node.style.removeProperty('outline-offset');
        }
        node.classList.remove('text-style-active','image-style-active','layout-style-active','image-style-frame','image-style-viewport','image-style-handle');
      });
      clone.inert = true;
      clone.setAttribute('aria-hidden', 'true');
      preview.append(clone);
      const scale = preview.clientWidth / (slide.offsetWidth || 1123);
      preview.style.height = `${(slide.offsetHeight || 794) * scale}px`;
      preview.style.setProperty('--thumb-scale', String(scale));
    };
    if (page.classList.contains('active')) button.refresh();
    else thumbnailObserver?.observe(button);
    return button;
  });
  function update() {
    items.forEach((button, index) => {
      const active = pages[index].classList.contains('active');
      button.classList.toggle('active', active);
      button.setAttribute('aria-current', active ? 'page' : 'false');
      button.tabIndex = active ? 0 : -1;
      if (active && !button.querySelector('.page-thumbnail-preview > *')) {
        thumbnailObserver?.unobserve(button);
        button.refresh();
      }
      if (active) button.scrollIntoView({ block:'nearest' });
    });
  }
  select.addEventListener('change', update);
  window.addEventListener('nai-page-change', update);
  list.addEventListener('keydown', event => {
    if (!['ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
    const from = items.indexOf(document.activeElement);
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : Math.max(0, Math.min(items.length - 1, from + (event.key === 'ArrowDown' ? 1 : -1)));
    event.preventDefault(); items[target]?.focus();
  });
  document.querySelector('#previous')?.addEventListener('click', update);
  document.querySelector('#next')?.addEventListener('click', update);
  document.querySelector('#overview')?.addEventListener('click', update);
  const dirty = new Set();
  let refreshQueued = false;
  const flush = () => {
    refreshQueued = false;
    if (window.naiEditHistory?.isBusy || document.querySelector('[data-export-ui-hidden]')) return;
    dirty.forEach(page => items[pages.indexOf(page)]?.refresh());
    dirty.clear();
  };
  const schedule = page => {
    dirty.add(page);
    if (refreshQueued || window.naiEditHistory?.isBusy || document.querySelector('[data-export-ui-hidden]')) return;
    refreshQueued = true; requestAnimationFrame(flush);
  };
  pages.forEach(page => new MutationObserver(() => schedule(page)).observe(page.querySelector('.slide') || page, {
    childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['style','src','class']
  }));
  window.addEventListener('nai-layout-change', event => {
    if (!event.detail?.viewportOnly) schedule(pages.find(page => page.classList.contains('active')) || pages[0]);
  });
  document.addEventListener('nai-edit-history-change', event => { if (!event.detail?.isBusy && dirty.size) { refreshQueued = true; requestAnimationFrame(flush); } });
  document.addEventListener('pointerup', () => { if (dirty.size && !window.naiEditHistory?.isBusy) schedule(pages.find(page => page.classList.contains('active')) || pages[0]); }, true);
  document.addEventListener('pointercancel', () => { if (dirty.size && !window.naiEditHistory?.isBusy) schedule(pages.find(page => page.classList.contains('active')) || pages[0]); }, true);
  update();
})();
