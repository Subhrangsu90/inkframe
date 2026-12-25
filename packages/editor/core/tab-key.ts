import { Plugin, type Command } from 'prosemirror-state';

/**
 * Tab and Shift+Tab for a block that needs them, such as a list. Esc and then Tab
 * leaves the editor, or people who use only the keyboard would be stuck in it.
 */
export const tabKey = (forward: Command, back: Command): Plugin => {
  let escaped = false;
  return new Plugin({
    props: {
      handleKeyDown(view, event) {
        const { key } = event;
        if (key === 'Shift') return false;
        const leaves = escaped && key === 'Tab';
        escaped = key === 'Escape';
        if (leaves) return false;
        if (key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return false;
        const command = event.shiftKey ? back : forward;
        if (!command(view.state, view.dispatch, view)) return false;
        event.preventDefault();
        return true;
      },
    },
  });
};
