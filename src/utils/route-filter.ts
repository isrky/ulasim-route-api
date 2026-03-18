export type RouteClass = 'regular' | 'night' | 'supplementary' | 'tram';

export function classifyRoute(lineCode: string): RouteClass {
  const base = lineCode.replace(/D$/, '');
  if (base.startsWith('T')) return 'tram';
  const num = parseInt(base, 10);
  if (isNaN(num)) return 'regular';
  if (num >= 900) return 'night';
  if (num % 5 !== 0) return 'supplementary';
  return 'regular';
}

export function isRoutableRoute(lineCode: string): boolean {
  const cls = classifyRoute(lineCode);
  return cls === 'regular' || cls === 'tram';
}
