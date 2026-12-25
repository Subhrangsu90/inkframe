import { closeHistory } from 'prosemirror-history';
import type { Transaction } from 'prosemirror-state';

const KEY = 'nib-own-undo-step';

/** Undo takes this change back alone, also when it comes right after another one. */
export const asOwnUndoStep = (tr: Transaction): Transaction => closeHistory(tr).setMeta(KEY, true);

/** For an extension that keeps the history itself, such as `/collab`. */
export const isOwnUndoStep = (tr: Transaction): boolean => tr.getMeta(KEY) === true;
