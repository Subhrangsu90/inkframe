const isApple = () =>
  typeof navigator !== 'undefined' && /Mac|iP(hone|[oa]d)/.test(navigator.platform);

const appleSigns: Record<string, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Mod: '⌘' };
const appleOrder = Object.keys(appleSigns);

const parts = (keys: string) => {
  const names = keys.split('-');
  const key = names.pop()!;
  return { names, key: key.length === 1 ? key.toUpperCase() : key };
};

/** `Mod-Shift-s` as people read it: `Ctrl+Shift+S`, or `⇧⌘S` on Apple devices. */
export function shortcutText(keys: string, apple = isApple()): string {
  const { names, key } = parts(keys);
  if (!apple) return [...names.map((name) => (name === 'Mod' ? 'Ctrl' : name)), key].join('+');
  names.sort((a, b) => appleOrder.indexOf(a) - appleOrder.indexOf(b));
  return names.map((name) => appleSigns[name] ?? name).join('') + key;
}

/** The same shortcut for `aria-keyshortcuts`. */
export function ariaShortcut(keys: string, apple = isApple()): string {
  const { names, key } = parts(keys);
  const spoken: Record<string, string> = { Mod: apple ? 'Meta' : 'Control', Ctrl: 'Control' };
  return [...names.map((name) => spoken[name] ?? name), key].join('+');
}
