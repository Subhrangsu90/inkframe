import * as z from 'zod/mini';
import { Name } from './name';

/** The most folders one person can have. */
export const MAX_FOLDERS = 500;
/** A folder in a folder in a folder is three levels. */
export const MAX_FOLDER_LEVELS = 10;

export const Folder = z.object({
  id: z.uuid(),
  name: z.string(),
  /** The folder it is in, or null at the top. */
  parentId: z.nullable(z.uuid()),
});
export type Folder = z.infer<typeof Folder>;

/** `GET /v1/folders`: all of the person's folders, in no special order. */
export const FolderList = z.object({ items: z.array(Folder) });
export type FolderList = z.infer<typeof FolderList>;

const FolderName = Name.check(z.minLength(1));

/**
 * `POST /v1/folders`. 409 `too_many_folders` or `too_deep` over the limits, and 404
 * `folder_not_found` when the parent is gone.
 */
export const CreateFolderBody = z.object({
  name: FolderName,
  parentId: z._default(z.nullable(z.uuid()), null),
});
export type CreateFolderBody = z.infer<typeof CreateFolderBody>;

/** `PATCH /v1/folders/:id`. 409 `folder_in_itself` for a parent that is inside it. */
export const UpdateFolderBody = z
  .object({ name: z.optional(FolderName), parentId: z.optional(z.nullable(z.uuid())) })
  .check(z.refine((body) => Object.keys(body).length > 0, 'Nothing to change'));
export type UpdateFolderBody = z.infer<typeof UpdateFolderBody>;
