import { describe, expect, it } from 'vitest';
import { can, roleCan, type Action, type Role } from './can';

const actions: Action[] = ['read', 'comment', 'edit', 'invite', 'manage'];

describe('roleCan', () => {
  // The table in the product plan, section 4.7.
  it.each<[Role, Action[]]>([
    ['viewer', ['read']],
    ['commenter', ['read', 'comment']],
    ['editor', ['read', 'comment', 'edit', 'invite']],
    ['owner', ['read', 'comment', 'edit', 'invite', 'manage']],
  ])('%s', (role, expected) => {
    expect(actions.filter((action) => roleCan(role, action))).toEqual(expected);
  });
});

describe('can', () => {
  const document = { ownerId: 'alice' };

  it.each(actions)('%s: the owner may, a stranger may not', (action) => {
    expect(can({ id: 'alice' }, action, document)).toBe(true);
    expect(can({ id: 'bob' }, action, document)).toBe(false);
  });
});
