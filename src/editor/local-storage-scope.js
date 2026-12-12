(() => {
  const ident = document.querySelector('meta[name="nai-document-id"]')?.content;
  if (!ident) return;
  const keys = new Set(['nai-text-styles-2027-v1','nai-text-content-2027-v1','nai-image-styles-2027-v1','nai-background-styles-2027-v1','nai-line-styles-2027-v1','nai-layout-styles-2027-v1','nai-elements-2027-v1','nai-comments-2027-v1','nai-edits-file-revision-v1','nai-edits-file-base-v1','nai-edits-source-revision-v1']);
  const prefix = `nai-document:${ident}:`;
  const storage = window.localStorage;
  const get = storage.getItem.bind(storage), set = storage.setItem.bind(storage), remove = storage.removeItem.bind(storage);
  storage.getItem = key => get(keys.has(String(key)) ? prefix + key : key);
  storage.setItem = (key, value) => set(keys.has(String(key)) ? prefix + key : key, value);
  storage.removeItem = key => remove(keys.has(String(key)) ? prefix + key : key);
  const add = window.addEventListener.bind(window);
  window.addEventListener = (type, listener, options) => {
    if (type !== 'storage') return add(type, listener, options);
    return add(type, event => {
      if (event.key && !event.key.startsWith(prefix) && (keys.has(event.key) || [...keys].some(key => event.key.startsWith('nai-document:') && event.key.endsWith(`:${key}`)))) return;
      const eventKey = event.key?.startsWith(prefix) ? event.key.slice(prefix.length) : event.key;
      listener.call(window, new StorageEvent('storage', { key: eventKey, newValue: event.newValue, oldValue: event.oldValue, url: event.url, storageArea: event.storageArea }));
    }, options);
  };
})();
