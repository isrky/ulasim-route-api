import { Type, type Static } from '@sinclair/typebox';

export const NearbyStationsQuerySchema = Type.Object({
  lat: Type.Number({ minimum: -90, maximum: 90 }),
  lng: Type.Number({ minimum: -180, maximum: 180 }),
  radius: Type.Optional(Type.Integer({ minimum: 50, maximum: 2000, default: 500 })),
});

export type NearbyStationsQuery = Static<typeof NearbyStationsQuerySchema>;

const StationWithDistanceSchema = Type.Object({
  stationId: Type.Integer(),
  stationName: Type.String(),
  lat: Type.Number(),
  lng: Type.Number(),
  distanceMeters: Type.Number(),
  routes: Type.Array(Type.String()),
});

export const NearbyStationsResponseSchema = Type.Object({
  stations: Type.Array(StationWithDistanceSchema),
});

export type NearbyStationsResponse = Static<typeof NearbyStationsResponseSchema>;
