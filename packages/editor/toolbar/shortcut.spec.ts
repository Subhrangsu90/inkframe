import { ariaShortcut, shortcutText } from './shortcut';

describe('shortcuts', () => {
  it.each([
    ['Mod-b', 'Ctrl+B', '⌘B', 'Control+B', 'Meta+B'],
    ['Mod-Shift-s', 'Ctrl+Shift+S', '⇧⌘S', 'Control+Shift+S', 'Meta+Shift+S'],
    ['Ctrl-Alt-Enter', 'Ctrl+Alt+Enter', '⌃⌥Enter', 'Control+Alt+Enter', 'Control+Alt+Enter'],
  ])('%s is written for people and for screen readers', (keys, text, apple, aria, ariaApple) => {
    expect(shortcutText(keys, false)).toBe(text);
    expect(shortcutText(keys, true)).toBe(apple);
    expect(ariaShortcut(keys, false)).toBe(aria);
    expect(ariaShortcut(keys, true)).toBe(ariaApple);
  });
});
