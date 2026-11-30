import { buildBusinessWhere, escapeLike } from './businesses.repository';

describe('escapeLike', () => {
  it.each([
    ['plain text', 'plain text'],
    ['100%', '100\\%'],
    ['a_b', 'a\\_b'],
    ['back\\slash', 'back\\\\slash'],
  ])('escapes %s', (input, expected) => {
    expect(escapeLike(input)).toBe(expected);
  });
});

describe('buildBusinessWhere', () => {
  it('matches everything without filters', () => {
    expect(buildBusinessWhere({})).toEqual({});
  });

  it('matches the category exactly, ignoring case', () => {
    expect(buildBusinessWhere({ category: 'barber' })).toEqual({
      category: { equals: 'barber', mode: 'insensitive' },
    });
  });

  it('searches anywhere in the name, ignoring case', () => {
    expect(buildBusinessWhere({ search: 'cut' })).toEqual({
      name: { contains: 'cut', mode: 'insensitive' },
    });
  });

  it('searches wildcard characters literally', () => {
    expect(buildBusinessWhere({ search: '%' })).toEqual({
      name: { contains: '\\%', mode: 'insensitive' },
    });
  });

  it('combines both filters with AND', () => {
    expect(buildBusinessWhere({ category: 'Barber', search: 'cut' })).toEqual({
      category: { equals: 'Barber', mode: 'insensitive' },
      name: { contains: 'cut', mode: 'insensitive' },
    });
  });
});
