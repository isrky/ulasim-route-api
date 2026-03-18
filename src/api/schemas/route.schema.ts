import { Type, type Static } from '@sinclair/typebox';

const LatLngSchema = Type.Object({
  lat: Type.Number({ minimum: -90, maximum: 90 }),
  lng: Type.Number({ minimum: -180, maximum: 180 }),
});

export const RouteRequestSchema = Type.Object({
  origin: LatLngSchema,
  destination: LatLngSchema,
  departureTime: Type.Optional(Type.String({ format: 'date-time' })),
  maxTransfers: Type.Optional(Type.Integer({ minimum: 0, maximum: 4, default: 2 })),
  maxWalkingDistance: Type.Optional(Type.Integer({ minimum: 100, maximum: 2000, default: 500 })),
});

export type RouteRequest = Static<typeof RouteRequestSchema>;

const LegSchema = Type.Object({
  type: Type.Union([Type.Literal('walk'), Type.Literal('bus')]),
  from: Type.Object({
    stationId: Type.Optional(Type.Integer()),
    stationName: Type.Optional(Type.String()),
    lat: Type.Number(),
    lng: Type.Number(),
  }),
  to: Type.Object({
    stationId: Type.Optional(Type.Integer()),
    stationName: Type.Optional(Type.String()),
    lat: Type.Number(),
    lng: Type.Number(),
  }),
  durationSeconds: Type.Integer(),
  distanceMeters: Type.Optional(Type.Integer()),
  lineCode: Type.Optional(Type.String()),
  lineName: Type.Optional(Type.String()),
  stopCount: Type.Optional(Type.Integer()),
  departureTime: Type.Optional(Type.String()),
  arrivalTime: Type.Optional(Type.String()),
});

const JourneySchema = Type.Object({
  totalDurationSeconds: Type.Integer(),
  totalWalkingSeconds: Type.Integer(),
  totalWalkingMeters: Type.Integer(),
  transferCount: Type.Integer(),
  departureTime: Type.String(),
  arrivalTime: Type.String(),
  legs: Type.Array(LegSchema),
});

export const RouteResponseSchema = Type.Object({
  journeys: Type.Array(JourneySchema),
  origin: LatLngSchema,
  destination: LatLngSchema,
});

export type RouteResponse = Static<typeof RouteResponseSchema>;
