// The chat's grouping: which lines share one name and one age; and which are unread.
import { describe, expect, it } from 'vitest';
import { GROUP_SPAN_MS, groupChat, unreadLines } from '../../client/lib/chat.ts';

const said = (id, userId, submitted) => ({ id, userId, author: userId, submitted });
const system = (id, submitted) => ({ id, submitted });
const ids = (groups) => groups.map((group) => group.map((line) => line.id));

describe('groupChat', () => {
  it('puts back-to-back lines from one player in one group', () => {
    const lines = [said('a', 'ann', 0), said('b', 'ann', 1_000), said('c', 'bob', 2_000)];

    expect(ids(groupChat(lines))).toEqual([['a', 'b'], ['c']]);
  });

  it('never groups a system line, with a player or with another system line', () => {
    const lines = [system('a', 0), system('b', 0), said('c', 'ann', 0), system('d', 0)];

    expect(ids(groupChat(lines))).toEqual([['a'], ['b'], ['c'], ['d']]);
  });

  it('starts a new group after a system line, even for the same player', () => {
    const lines = [said('a', 'ann', 0), system('b', 0), said('c', 'ann', 0)];

    expect(ids(groupChat(lines))).toEqual([['a'], ['b'], ['c']]);
  });

  it('closes a group once it spans more than the limit from its first line', () => {
    const lines = [
      said('a', 'ann', 0),
      said('b', 'ann', GROUP_SPAN_MS - 60_000),
      said('c', 'ann', GROUP_SPAN_MS),
      said('d', 'ann', GROUP_SPAN_MS + 1),
    ];

    expect(ids(groupChat(lines))).toEqual([['a', 'b', 'c'], ['d']]);
  });

  it('keeps two accounts apart while they share a name', () => {
    const lines = [said('a', 'ann', 0), { ...said('b', 'ann2', 0), author: 'ann' }];

    expect(ids(groupChat(lines))).toEqual([['a'], ['b']]);
  });

  it("keeps one account's lines together across a rename", () => {
    const lines = [said('a', 'ann', 0), { ...said('b', 'ann', 1_000), author: 'Annie' }];

    expect(ids(groupChat(lines))).toEqual([['a', 'b']]);
  });

  it('groups old lines stored without an account by name', () => {
    const old = (id, author) => ({ id, author, submitted: 0 });
    const lines = [old('a', 'ann'), old('b', 'ann'), old('c', 'bob')];

    expect(ids(groupChat(lines))).toEqual([['a', 'b'], ['c']]);
  });

  it('returns no groups for no lines', () => {
    expect(groupChat([])).toEqual([]);
  });
});

describe('unreadLines', () => {
  it("is the other players' lines not seen yet, in their order", () => {
    const lines = [
      { _id: 'old', userId: 'ann', author: 'ann', submitted: 0 },
      { _id: 'mine', userId: 'me', author: 'me', submitted: 1 },
      { _id: 'system', submitted: 2 },
      { _id: 'a', userId: 'ann', author: 'ann', submitted: 3 },
      { _id: 'b', userId: 'bob', author: 'bob', submitted: 4 },
    ];

    const unread = unreadLines(lines, new Set(['old']), 'me');

    expect(unread.map((line) => line._id)).toEqual(['a', 'b']);
  });

  it('leaves out the older lines that arrive over the first one seen', () => {
    const line = (_id, submitted) => ({ _id, userId: 'ann', author: 'ann', submitted });
    const lines = [line('older', 0), line('seen', 1), line('new', 2)];

    expect(unreadLines(lines, new Set(['seen']), 'me').map(({ _id }) => _id)).toEqual(['new']);
    expect(unreadLines(lines, new Set(), 'me')).toHaveLength(3);
  });
});
