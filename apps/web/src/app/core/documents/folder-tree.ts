import type { Folder } from '@nib0/contracts';

/** By name, as a person sorts them: "Week 2" before "Week 10". */
export const inOrder = (folders: readonly Folder[]): Folder[] => {
  const names = new Intl.Collator(undefined, { numeric: true });
  return [...folders].sort((a, b) => names.compare(a.name, b.name));
};

/** The folders in one folder, or at the top. */
export const foldersIn = (all: readonly Folder[], parentId: string | null): Folder[] =>
  all.filter((folder) => folder.parentId === parentId);

/** The ids of a folder and of all those inside it, at any depth. */
export const withInside = (all: readonly Folder[], id: string): Set<string> => {
  const found = new Set([id]);
  // A set also visits what is added on the way.
  for (const parentId of found) for (const { id } of foldersIn(all, parentId)) found.add(id);
  return found;
};

/** The folders a folder is in, the nearest first. */
export const foldersAround = (all: readonly Folder[], id: string): Folder[] => {
  const parentId = all.find((folder) => folder.id === id)?.parentId;
  const parent = all.find((folder) => folder.id === parentId);
  return parent ? [parent, ...foldersAround(all, parent.id)] : [];
};

interface Row {
  folder: Folder;
  parent: Folder | null;
  /** 0 is the top. */
  level: number;
}

/** Every folder, below the one it is in. */
export const asRows = (all: readonly Folder[], parent: Folder | null = null, level = 0): Row[] =>
  foldersIn(all, parent?.id ?? null).flatMap((folder) => [
    { folder, parent, level },
    ...asRows(all, folder, level + 1),
  ]);
