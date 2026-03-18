import { describe, it, expect } from 'vitest';
import { classifyRoute, isRoutableRoute } from './route-filter.js';

describe('classifyRoute', () => {
  it('classifies regular routes (divisible by 5, < 900)', () => {
    expect(classifyRoute('110')).toBe('regular');
    expect(classifyRoute('320')).toBe('regular');
    expect(classifyRoute('500')).toBe('regular');
    expect(classifyRoute('440')).toBe('regular');
  });

  it('classifies D-suffix as same base class', () => {
    expect(classifyRoute('110D')).toBe('regular');
    expect(classifyRoute('320D')).toBe('regular');
    expect(classifyRoute('910D')).toBe('night');
    expect(classifyRoute('111D')).toBe('supplementary');
  });

  it('classifies night routes (>= 900)', () => {
    expect(classifyRoute('900')).toBe('night');
    expect(classifyRoute('910')).toBe('night');
    expect(classifyRoute('930')).toBe('night');
    expect(classifyRoute('999')).toBe('night');
  });

  it('classifies supplementary routes (not divisible by 5, < 900)', () => {
    expect(classifyRoute('111')).toBe('supplementary');
    expect(classifyRoute('141')).toBe('supplementary');
    expect(classifyRoute('321')).toBe('supplementary');
    expect(classifyRoute('442')).toBe('supplementary');
  });

  it('classifies tram routes', () => {
    expect(classifyRoute('T1')).toBe('tram');
    expect(classifyRoute('T2')).toBe('tram');
    expect(classifyRoute('T3')).toBe('tram');
  });

  it('classifies non-numeric non-tram as regular', () => {
    expect(classifyRoute('ABC')).toBe('regular');
  });
});

describe('isRoutableRoute', () => {
  it('returns true for regular routes', () => {
    expect(isRoutableRoute('110')).toBe(true);
    expect(isRoutableRoute('320')).toBe(true);
    expect(isRoutableRoute('440D')).toBe(true);
  });

  it('returns true for tram routes', () => {
    expect(isRoutableRoute('T1')).toBe(true);
    expect(isRoutableRoute('T2')).toBe(true);
  });

  it('returns false for night routes', () => {
    expect(isRoutableRoute('910')).toBe(false);
    expect(isRoutableRoute('930')).toBe(false);
  });

  it('returns false for supplementary routes', () => {
    expect(isRoutableRoute('111')).toBe(false);
    expect(isRoutableRoute('141')).toBe(false);
  });
});
