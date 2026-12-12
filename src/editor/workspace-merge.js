(() => {
  const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
  const own = (value, key) => value !== null && value !== undefined && Object.hasOwn(value, key) ? value[key] : undefined;
  const equal = (a, b) => {
    if (a === b) return true;
    if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => equal(value, b[index]));
    if (!plain(a) || !plain(b)) return false;
    const aKeys = Object.keys(a).sort(), bKeys = Object.keys(b).sort();
    return aKeys.length === bKeys.length && aKeys.every((key, index) => key === bKeys[index] && equal(a[key], b[key]));
  };
  const safe = value => {
    if (Array.isArray(value)) return value.every(safe);
    if (!plain(value)) return true;
    return Object.keys(value).every(key => key !== '__proto__' && key !== 'constructor' && key !== 'prototype' && safe(value[key]));
  };
  const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const merge = (base, local, remote, forceUnknown = false) => {
    const conflicts = [];
    if (forceUnknown) {
      if (equal(local, remote)) return { value: copy(remote), conflicts };
      return { value: copy(remote), conflicts: [{ path: [], base: undefined, local: copy(local), remote: copy(remote) }] };
    }
    const walk = (b, l, r, path) => {
      if (equal(l, b)) return copy(r);
      if (equal(r, b) || equal(l, r)) return copy(l);
      if ((plain(b) || b === undefined) && plain(l) && plain(r)) {
        b ||= Object.create(null);
        const out = Object.create(null);
        for (const key of new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)])) {
          if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new Error('안전하지 않은 편집 키');
          const value = walk(own(b, key), own(l, key), own(r, key), [...path, key]);
          if (value !== undefined) out[key] = value;
        }
        return out;
      }
      const conflict = { path, base: copy(b), local: copy(l), remote: copy(r) };
      conflicts.push(conflict);
      return copy(r);
    };
    const value = walk(base, local, remote, []);
    return { value, conflicts };
  };
  const resolve = (value, conflicts, choices) => {
    const out = copy(value);
    for (const conflict of conflicts) {
      const chosen = choices[JSON.stringify(conflict.path)] === 'local' ? conflict.local : conflict.remote;
      if (!conflict.path.length) return copy(chosen);
      let parent = out;
      for (const key of conflict.path.slice(0, -1)) {
        if (!Object.hasOwn(parent, key) || !plain(parent[key])) parent[key] = Object.create(null);
        parent = parent[key];
      }
      const key = conflict.path.at(-1);
      if (chosen === undefined) delete parent[key]; else parent[key] = copy(chosen);
    }
    return out;
  };
  window.naiWorkspaceMerge = { merge, resolve, plain, safe, equal };
})();
