import type { NodeSpec } from 'prosemirror-model';

/**
 * The root. It has no attributes, because the Yjs binding doesn't sync them:
 * page setup lives in the Yjs `settings` map (product plan, section 4.3).
 */
export const doc: NodeSpec = {
  content: '(block | table)+',
};
