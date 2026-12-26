/** The heading of the dialog that is open. There is one at a time. */
export const DIALOG_TITLE_ID = 'dialog-title';

/** A document or a folder that is about to go somewhere else. */
export interface Movable {
  name: string;
  /** The folder it is in, or null. */
  from: string | null;
  /** The folders it can't go to: a folder itself, and those inside it. */
  closed: ReadonlySet<string>;
  move: (folderId: string | null) => Promise<unknown>;
}
