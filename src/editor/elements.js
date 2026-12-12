(() => {
  const key = 'nai-elements-2027-v1';
  const htmlTags = new Set(['div','section','article','figure','h1','h2','h3','p','span','strong','b','small','li','td','th','img','br','svg']);
  const svgTags = new Set(['svg','g','line','path','rect','circle']);
  const htmlAttrs = new Set(['src','alt','width','height']);
  const svgAttrs = new Set(['viewBox','width','height','x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','d','fill','stroke','stroke-width','stroke-dasharray','stroke-dashoffset','stroke-linecap','preserveAspectRatio','data-nai-shape','vector-effect']);
  const dashNumber = '(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:px|%)?';
  const dashArrayPattern = new RegExp(`^${dashNumber}(?:(?: *, *| +)${dashNumber}){0,31}$`);
  const styleNames = new Set(['position','left','top','width','height','maxWidth','maxHeight','minWidth','minHeight','transform','fontSize','fontFamily','fontWeight','fontStyle','lineHeight','letterSpacing','textAlign','textDecoration','textTransform','textIndent','whiteSpace','wordBreak','overflowWrap','color','backgroundColor','border','borderColor','borderWidth','borderStyle','borderRadius','objectFit','objectPosition','opacity','padding','margin','boxSizing','display','overflow','pointerEvents','zIndex','fill','stroke','strokeWidth']);
  const numericStyles = new Set(['left','top','width','height','maxWidth','maxHeight','minWidth','minHeight','transform','fontSize','lineHeight','letterSpacing','textIndent','border','borderWidth','borderRadius','objectPosition','opacity','padding','margin','zIndex','strokeWidth']);
  const sourceNodeIds = new Set([...document.querySelectorAll('[data-editor-id]')].map(node => node.dataset.editorId));
  const ids = new Set([...document.querySelectorAll('.slide[data-editor-id]')].map(slide => slide.dataset.editorId));
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const uuid = () => crypto.randomUUID();
  let records = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid added elements map');
    records = parsed;
  } catch (error) {
    console.error('Added elements could not be loaded.', error);
  }
  function validateNode(node, seen, state, depth = 0, svg = false) {
    if (!node || typeof node !== 'object' || Array.isArray(node) || depth > 12 || ++state.count > 10000 || Object.keys(node).sort().join(',') !== 'attrs,children,id,style,tag') throw new Error('Invalid added element tree');
    if (!idPattern.test(node.id) || seen.has(node.id)) throw new Error('Invalid or duplicate added element ID');
    seen.add(node.id);
    if (!(svg ? svgTags : htmlTags).has(node.tag)) throw new Error('Unsupported added element tag');
    svg ||= node.tag === 'svg';
    const { attrs, style, children } = node;
    if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs) || !style || typeof style !== 'object' || Array.isArray(style) || !Array.isArray(children) || children.length > 300) throw new Error('Invalid added element fields');
    const allowed = svg ? svgAttrs : htmlAttrs;
    if (Object.keys(attrs).some(name => !allowed.has(name)) || Object.keys(style).some(name => !styleNames.has(name))) throw new Error('Unsupported added element attribute or style');
    if (node.tag === 'img' && (typeof attrs.src !== 'string' || attrs.src.length > 2000000 || !/^(?:https?:\/\/|data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml);base64,)/i.test(attrs.src))) throw new Error('Invalid added image URL');
    if (node.tag === 'img' && attrs.src.toLowerCase().startsWith('data:')) { try { atob(attrs.src.split(',')[1]); } catch { throw new Error('Invalid added image URL'); } }
    for (const [name, value] of Object.entries(attrs)) {
      if (name === 'src') continue;
      if (name === 'data-nai-shape') { if (node.tag !== 'svg' || !['circle','rectangle','triangle','star'].includes(value)) throw new Error('Invalid added SVG shape'); continue; }
      if (name === 'preserveAspectRatio' && value !== 'none') throw new Error('Invalid added SVG aspect setting');
      if (name === 'vector-effect' && value !== 'non-scaling-stroke') throw new Error('Invalid added SVG vector effect');
      if (name === 'stroke-linecap' && !['butt','round','square'].includes(value)) throw new Error('Invalid added SVG line cap');
      if (name === 'stroke-dasharray' && !(value === 'none' || typeof value === 'string' && value.length <= 200 && /^[\x20-\x7E]+$/.test(value) && dashArrayPattern.test(value) && [...value.matchAll(/[0-9]+(?:\.[0-9]*)?|\.[0-9]+/g)].every(match => Number.isFinite(Number(match[0])) && Number(match[0]) <= 10000))) throw new Error('Invalid added SVG dash pattern');
      if (name === 'stroke-dashoffset' && !(typeof value === 'string' && /^[\x20-\x7E]+$/.test(value) && /^-?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:px|%)?$/.test(value) && Number.isFinite(Number.parseFloat(value)) && Math.abs(Number.parseFloat(value)) <= 10000)) throw new Error('Invalid added SVG dash offset');
      if (name === 'alt') { if (typeof value !== 'string' || value.length > 1000 || /[\u0000-\u001f]/.test(value)) throw new Error('Invalid image alternative text'); continue; }
      if (['width','height','x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','stroke-width'].includes(name)) {
        if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 10000) throw new Error('Invalid added SVG geometry');
      } else if (typeof value !== 'string' || value.length > 20000 || !/^[A-Za-z0-9#.,()%+_ /-]*$/.test(value)) throw new Error('Invalid added SVG attribute');
    }
    for (const [name, value] of Object.entries(style)) {
      const valid = name === 'fontFamily' ? /^[\p{L}\p{N}\p{M}\s"',-]+$/u.test(value) : /^[A-Za-z0-9#.,()%+_ /-]*$/.test(value);
      const numericValue = value.replace(/#[\da-f]{3,8}\b/gi, '');
      if (typeof value !== 'string' || !value || value.length > 200 || !valid || /(?:url|var|expression|javascript)/i.test(value) || (numericStyles.has(name) && [...numericValue.matchAll(/-?\d+(?:\.\d+)?/g)].some(match => Math.abs(Number(match[0])) > 10000))) throw new Error('Invalid added element style');
    }
    if (['img','br'].includes(node.tag) && children.length) throw new Error('Void elements cannot have children');
    for (const child of children) {
      if (typeof child === 'string') {
        if (svg || node.tag === 'img' || child.length > 4000) throw new Error('Invalid added element text');
      } else validateNode(child, seen, state, depth + 1, svg);
    }
  }
  function validate(map) {
    const seen = new Set(sourceNodeIds), state = { count: 0 };
    if (Object.keys(map).length > 1000 || new Blob([JSON.stringify(map)]).size > 2 * 1024 * 1024) throw new Error('Added elements exceed size limits');
    for (const [id, record] of Object.entries(map)) {
      if (!idPattern.test(id) || !record || typeof record !== 'object' || Array.isArray(record) || Object.keys(record).some(name => !['slideId','node','deleted'].includes(name)) || !idPattern.test(record.slideId) || !ids.has(record.slideId) || (record.deleted !== undefined && typeof record.deleted !== 'boolean') || record.node?.id !== id) throw new Error('Invalid added element record or slide');
      validateNode(record.node, seen, state);
    }
  }
  function build(node, root = false, registerIds = true) {
    const namespace = svgTags.has(node.tag) || node.tag === 'svg' ? 'http://www.w3.org/2000/svg' : null;
    const element = namespace ? document.createElementNS(namespace, node.tag) : document.createElement(node.tag);
    for (const [name, value] of Object.entries(node.attrs)) element.setAttribute(name, String(value));
    Object.assign(element.style, node.style);
    if (registerIds) { element.dataset.editorId = node.id; if (root) element.dataset.addedElementId = node.id; }
    for (const child of node.children) element.append(typeof child === 'string' ? document.createTextNode(child) : build(child, false, registerIds));
    return element;
  }
  const rendered = new Map();
  function slideFor(record) {
    const slide = document.querySelector(`.slide[data-editor-id="${CSS.escape(record.slideId)}"]`);
    if (!slide) throw new Error(`Added element slide is missing: ${record.slideId}`);
    return slide;
  }
  function announce(type, record, node) { document.dispatchEvent(new CustomEvent('nai-element-lifecycle', { detail: { type, record, node } })); }
  function materialize(record, type = 'restore') {
    const slide = slideFor(record), node = rendered.get(record.node.id) || build(record.node, true);
    rendered.set(record.node.id, node);
    if (!record.deleted) { slide.append(node); announce(type, record, node); }
    return node;
  }
  function persist(next) { localStorage.setItem(key, JSON.stringify(next)); }
  function commit(next, render, rollback) {
    persist(next);
    const before = records;
    records = next;
    try { render(); }
    catch (error) {
      rollback?.();
      records = before;
      try { persist(before); } catch { /* Keep the rendering error; storage may be unavailable. */ }
      throw error;
    }
  }
  try {
    validate(records);
    Object.values(records).forEach(materialize);
  } catch (error) {
    console.error('Added elements were not rendered.', error);
  }
  window.naiElements = {
    key,
    all: () => records,
    get: id => records[id],
    createMany(items) {
      let count = 0;
      const copy = (node, depth = 0) => {
        if (!node || typeof node !== 'object' || Array.isArray(node) || depth > 12 || ++count > 10000 || !Array.isArray(node.children) || node.children.length > 300) throw new Error('Invalid added element tree');
        return { id: uuid(), tag: node.tag, style: { ...node.style }, attrs: { ...node.attrs }, children: node.children.map(child => typeof child === 'string' ? child : copy(child, depth + 1)) };
      };
      if (!Array.isArray(items) || !items.length) return [];
      if (items.length > 1000) throw new Error('Added elements exceed size limits');
      const made = items.map(({ slideId, node }) => {
        if (!ids.has(slideId)) throw new Error('Added element slide is missing');
        return { slideId, node: copy(node) };
      });
      const next = { ...records, ...Object.fromEntries(made.map(record => [record.node.id, record])) };
      validate(next);
      const prepared = made.map(record => [record, build(record.node, true)]), attached = [];
      commit(next, () => {
        for (const [record, node] of prepared) { slideFor(record).append(node); rendered.set(record.node.id, node); attached.push([record, node]); }
        attached.forEach(([record, node]) => announce('add', record, node));
      }, () => attached.forEach(([record, node]) => { node.remove(); rendered.delete(record.node.id); }));
      return made;
    },
    create(slideId, node) { return this.createMany([{ slideId, node }])[0]; },
    removeMany(values) {
      const selected = [...new Set(values)].filter(id => records[id] && !records[id].deleted);
      if (!selected.length) return [];
      const before = selected.map(id => ({ ...records[id], deleted: false })), next = { ...records };
      selected.forEach(id => { next[id] = { ...records[id], deleted: true }; });
      commit(next, () => selected.forEach(id => {
        const node = rendered.get(id);
        announce('remove', records[id], node);
        node?.remove();
      }));
      return before;
    },
    remove(id) { return this.removeMany([id])[0] || null; },
    restoreMany(values) {
      if (!Array.isArray(values) || !values.length) return [];
      const restored = values.map(record => ({ ...record, deleted: false }));
      const next = { ...records, ...Object.fromEntries(restored.map(record => [record.node.id, record])) };
      validate(next);
      const prepared = restored.map(record => [record, rendered.get(record.node.id) || build(record.node, true)]), attached = [];
      commit(next, () => {
        for (const [record, node] of prepared) { slideFor(record).append(node); rendered.set(record.node.id, node); attached.push([record, node]); }
        attached.forEach(([record, node]) => announce('restore', record, node));
      }, () => attached.forEach(([, node]) => node.remove()));
      return restored;
    },
    restore(record) { return this.restoreMany([record])[0]; },
    preview(items) {
      const roots = items.map(({ slideId, node }) => { const root = build(node, true, false); root.dataset.duplicatePreview = ''; slideFor({ slideId }).append(root); return root; });
      return { roots, remove() { roots.forEach(node => node.remove()); } };
    },
    materialize
  };
})();
