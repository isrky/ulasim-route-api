import { describe, it, expect } from 'vitest';
import { addToBag, getBestArrivalFromBag, type BagLabel } from './types.js';

function makeLabel(overrides: Partial<BagLabel> = {}): BagLabel {
  return {
    arrivalTime: 1000,
    boardedRoute: null,
    boardedAtStop: null,
    previousLabel: null,
    legType: 'bus',
    round: 1,
    stopId: 1,
    waitingSeconds: 0,
    ...overrides,
  };
}

describe('addToBag', () => {
  it('adds label to empty bag', () => {
    const bags = new Map<number, BagLabel[]>();
    const label = makeLabel({ stopId: 1, arrivalTime: 100 });
    const added = addToBag(bags, 1, label, 5);

    expect(added).toBe(true);
    expect(bags.get(1)?.length).toBe(1);
  });

  it('rejects dominated label (same route, worse time)', () => {
    const bags = new Map<number, BagLabel[]>();
    const existing = makeLabel({ arrivalTime: 100, boardedRoute: 'A' });
    addToBag(bags, 1, existing, 5);

    const worse = makeLabel({ arrivalTime: 200, boardedRoute: 'A' });
    const added = addToBag(bags, 1, worse, 5);

    expect(added).toBe(false);
    expect(bags.get(1)?.length).toBe(1);
  });

  it('accepts non-dominated label (different route)', () => {
    const bags = new Map<number, BagLabel[]>();
    addToBag(bags, 1, makeLabel({ arrivalTime: 100, boardedRoute: 'A' }), 5);
    const added = addToBag(bags, 1, makeLabel({ arrivalTime: 200, boardedRoute: 'B' }), 5);

    expect(added).toBe(true);
    expect(bags.get(1)?.length).toBe(2);
  });

  it('replaces dominated label when new is better', () => {
    const bags = new Map<number, BagLabel[]>();
    addToBag(bags, 1, makeLabel({ arrivalTime: 200, boardedRoute: 'A' }), 5);
    const added = addToBag(bags, 1, makeLabel({ arrivalTime: 100, boardedRoute: 'A' }), 5);

    expect(added).toBe(true);
    expect(bags.get(1)?.length).toBe(1);
    expect(bags.get(1)![0]!.arrivalTime).toBe(100);
  });

  it('maintains sorted order by arrivalTime', () => {
    const bags = new Map<number, BagLabel[]>();
    addToBag(bags, 1, makeLabel({ arrivalTime: 300, boardedRoute: 'C' }), 5);
    addToBag(bags, 1, makeLabel({ arrivalTime: 100, boardedRoute: 'A' }), 5);
    addToBag(bags, 1, makeLabel({ arrivalTime: 200, boardedRoute: 'B' }), 5);

    const bag = bags.get(1)!;
    expect(bag[0]!.arrivalTime).toBe(100);
    expect(bag[1]!.arrivalTime).toBe(200);
    expect(bag[2]!.arrivalTime).toBe(300);
  });

  it('respects maxBagSize', () => {
    const bags = new Map<number, BagLabel[]>();
    for (let i = 0; i < 10; i++) {
      addToBag(bags, 1, makeLabel({ arrivalTime: i * 100, boardedRoute: `R${i}` }), 3);
    }

    expect(bags.get(1)?.length).toBe(3);
    expect(bags.get(1)![0]!.arrivalTime).toBe(0);
  });
});

describe('getBestArrivalFromBag', () => {
  it('returns MAX_SAFE_INTEGER for empty/missing bag', () => {
    const bags = new Map<number, BagLabel[]>();
    expect(getBestArrivalFromBag(bags, 999)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('returns lowest arrival time', () => {
    const bags = new Map<number, BagLabel[]>();
    addToBag(bags, 1, makeLabel({ arrivalTime: 300, boardedRoute: 'A' }), 5);
    addToBag(bags, 1, makeLabel({ arrivalTime: 100, boardedRoute: 'B' }), 5);

    expect(getBestArrivalFromBag(bags, 1)).toBe(100);
  });
});
