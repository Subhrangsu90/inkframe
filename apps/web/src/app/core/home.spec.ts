import { HOME, pageAfterSignIn } from './home';

describe('pageAfterSignIn', () => {
  it('returns to the page the person was opening', () => {
    expect(pageAfterSignIn('/doc/1?x=2')).toBe('/doc/1?x=2');
  });

  it.each([undefined, '', 'https://evil.example', '//evil.example', '/\\evil.example', 'doc/1'])(
    'starts at home for %j',
    (next) => expect(pageAfterSignIn(next)).toBe(HOME),
  );
});
