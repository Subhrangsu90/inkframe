import {
  MAX_FOLDER_LEVELS,
  MAX_FOLDERS,
  type ChangedDocuments,
  type CreateFolderBody,
  type Folder,
  type FolderList,
  type UpdateFolderBody,
} from '@nib0/contracts';
import { withUser, type Db, type Tx } from '../../common/config/db';
import ApiError from '../../common/utils/api-error';
import { trashFolders } from '../documents/documents.repository';
import * as repository from './folders.repository';
import type { FolderRow } from './folders.repository';

const toFolder = ({ id, name, parentId }: FolderRow): Folder => ({ id, name, parentId });

const find = (all: FolderRow[], id: string): FolderRow => {
  const folder = all.find((row) => row.id === id);
  if (!folder) throw repository.notFound();
  return folder;
};

/** The folder and everything inside it, one list for each level. */
const levelsFrom = (all: FolderRow[], id: string): FolderRow[][] => {
  const levels = [[find(all, id)]];
  for (;;) {
    const parents = new Set(levels.at(-1)?.map((row) => row.id));
    const next = all.filter(({ parentId }) => parentId !== null && parents.has(parentId));
    if (next.length === 0) return levels;
    levels.push(next);
  }
};

/** 1 for a folder at the top. */
const levelOf = (all: FolderRow[], id: string): number => {
  const { parentId } = find(all, id);
  return parentId === null ? 1 : levelOf(all, parentId) + 1;
};

const checkLevels = (levels: number): void => {
  if (levels > MAX_FOLDER_LEVELS) {
    throw ApiError.conflict('Folders can not be nested any deeper.', 'too_deep');
  }
};

interface FoldersOptions {
  /** Called for each document that went to the trash with its folder. */
  onAccessChange?: (documentId: string) => void;
}

/** What a signed-in person can do with their folders. A stranger's folder doesn't exist. */
const createFoldersService = (
  db: Db,
  { onAccessChange = () => undefined }: FoldersOptions = {},
) => {
  /** All of the person's folders, which stay as they are while `work` changes one. */
  const change = <T>(userId: string, work: (tx: Tx, all: FolderRow[]) => Promise<T>): Promise<T> =>
    withUser(db, userId, async (tx) => {
      await repository.lock(tx, userId);
      return work(tx, await repository.list(tx, userId));
    });

  return {
    list: (userId: string): Promise<FolderList> =>
      withUser(db, userId, async (tx) => ({
        items: (await repository.list(tx, userId)).map(toFolder),
      })),

    create: (userId: string, { name, parentId }: CreateFolderBody): Promise<Folder> =>
      change(userId, async (tx, all) => {
        if (all.length >= MAX_FOLDERS) {
          throw ApiError.conflict('There are too many folders.', 'too_many_folders');
        }
        if (parentId !== null) checkLevels(levelOf(all, parentId) + 1);
        return toFolder(await repository.insert(tx, { ownerId: userId, name, parentId }));
      }),

    update: (userId: string, id: string, body: UpdateFolderBody): Promise<Folder> =>
      change(userId, async (tx, all) => {
        const levels = levelsFrom(all, id);
        const { parentId } = body;
        if (parentId) {
          if (levels.flat().some((row) => row.id === parentId)) {
            throw ApiError.conflict('A folder can not be inside itself.', 'folder_in_itself');
          }
          checkLevels(levelOf(all, parentId) + levels.length);
        }
        await repository.update(tx, id, body);
        return { ...toFolder(find(all, id)), ...body };
      }),

    /** With the folders inside it. Their documents go to the trash. */
    delete: async (userId: string, id: string): Promise<ChangedDocuments> => {
      const ids = await change(userId, async (tx, all) => {
        const folderIds = levelsFrom(all, id)
          .flat()
          .map((row) => row.id);
        const trashed = await trashFolders(tx, folderIds);
        await repository.deleteMany(tx, folderIds);
        return trashed;
      });
      for (const documentId of ids) onAccessChange(documentId);
      return { ids };
    },
  };
};

type FoldersService = ReturnType<typeof createFoldersService>;

export { createFoldersService };
export type { FoldersService };
