import type { Folder } from '@nib0/contracts';
import { asRows, foldersAround, inOrder, withInside } from './folder-tree';

const folder = (id: string, parentId: string | null = null, name = id): Folder => ({
  id,
  name,
  parentId,
});

describe('folder tree', () => {
  const all = [folder('a'), folder('b', 'a'), folder('c', 'b'), folder('d', 'a'), folder('e')];

  it('sorts names as people do', () => {
    const names = ['Week 10', 'éclair', 'Week 2', 'Zoo', 'apple'];
    expect(inOrder(names.map((name) => folder(name))).map(({ name }) => name)).toEqual([
      'apple',
      'éclair',
      'Week 2',
      'Week 10',
      'Zoo',
    ]);
  });

  it('finds what is inside a folder and what is around it', () => {
    expect([...withInside(all, 'a')].sort()).toEqual(['a', 'b', 'c', 'd']);
    expect([...withInside(all, 'e')]).toEqual(['e']);
    expect(foldersAround(all, 'c').map(({ id }) => id)).toEqual(['b', 'a']);
    expect(foldersAround(all, 'e')).toEqual([]);
    expect(foldersAround(all, 'gone')).toEqual([]);
  });

  it('lists each folder below the one it is in', () => {
    expect(asRows(all).map(({ folder, parent, level }) => [folder.id, parent?.id, level])).toEqual([
      ['a', undefined, 0],
      ['b', 'a', 1],
      ['c', 'b', 2],
      ['d', 'a', 1],
      ['e', undefined, 0],
    ]);
  });
});
