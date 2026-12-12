(() => {
  const undoStack = [], redoStack = [], beforeActions = [], busy = new Set();
  const limit = 50;
  let replaying = false;
  let coalescingKey = null;

  const blocked = () => busy.size || window.naiWorkspaceExporting || window.naiCommentBusy || window.parent?.naiWorkspaceExporting || window.parent?.naiCommentBusy || window.parent?.document?.querySelector('#save')?.disabled || document.querySelector('dialog[open]') || document.documentElement.classList.contains('nai-comment-cursor');
  function notify() { document.dispatchEvent(new CustomEvent('nai-edit-history-change', { detail: { canUndo: undoStack.length > 0, canRedo: redoStack.length > 0, isBusy: !!blocked() } })); }
  function flush() { beforeActions.forEach(action => action()); }
  function undo() {
    coalescingKey = null;
    if (blocked()) return;
    flush();
    const edit = undoStack.pop();
    if (!edit) return;
    replaying = true;
    try { edit.undo(); if (typeof edit.redo === 'function') redoStack.push(edit); }
    catch (error) { undoStack.push(edit); throw error; }
    finally { replaying = false; }
    notify();
  }
  function redo() {
    coalescingKey = null;
    if (blocked()) return;
    flush();
    const edit = redoStack.pop();
    if (!edit) return;
    replaying = true;
    try { edit.redo(); undoStack.push(edit); }
    catch (error) { redoStack.push(edit); throw error; }
    finally { replaying = false; }
    notify();
  }
  window.naiEditHistory = {
    record(edit) {
      if (!replaying && typeof edit?.undo === 'function') {
        if (edit.coalesceKey && edit.coalesceKey === coalescingKey && undoStack.at(-1)?.coalesceKey === edit.coalesceKey) {
          const previous = undoStack.at(-1);
          undoStack[undoStack.length - 1] = { ...edit, undo: previous.undo };
        } else undoStack.push(edit);
        coalescingKey = edit.coalesceKey || null;
        redoStack.length = 0;
        if (undoStack.length > limit) undoStack.shift();
        notify();
      }
    },
    breakCoalescing() { coalescingKey = null; },
    undo,
    redo,
    beforeAction(action) { if (typeof action === 'function' && !beforeActions.includes(action)) beforeActions.push(action); },
    setBusy(name, value) { value ? busy.add(name) : busy.delete(name); notify(); },
    get canUndo() { return undoStack.length > 0; },
    get canRedo() { return redoStack.length > 0; },
    get isBusy() { return !!blocked(); }
  };
  document.addEventListener('keydown', event => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const key = event.key?.toLowerCase();
    const isUndo = key === 'z' || event.code === 'KeyZ';
    const isRedo = (isUndo && event.shiftKey) || ((!event.shiftKey) && (key === 'y' || event.code === 'KeyY'));
    if (!isUndo && !isRedo) return;
    const target = event.target;
    const element = target instanceof Element ? target : target?.parentElement;
    if (target?.isContentEditable || element?.closest?.('[contenteditable],input,textarea,select') || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName) || blocked()) return;
    event.preventDefault();
    isRedo ? redo() : undo();
  });
  document.addEventListener('keydown', event => {
    const arrow = ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key);
    if (event.key === 'Shift') return;
    if (!arrow) { coalescingKey = null; return; }
    const target = event.target;
    const element = target instanceof Element ? target : target?.parentElement;
    if (target?.isContentEditable || element?.closest?.('[contenteditable],input,textarea,select') || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName)) coalescingKey = null;
  }, true);
  document.addEventListener('pointerdown', () => { coalescingKey = null; }, true);
  document.addEventListener('nai-before-save', () => { coalescingKey = null; });
  window.addEventListener('blur', () => { coalescingKey = null; });
})();
