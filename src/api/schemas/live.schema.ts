import { Type, type Static } from '@sinclair/typebox';

export const LiveDataParamsSchema = Type.Object({
  lineCode: Type.String(),
});

export type LiveDataParams = Static<typeof LiveDataParamsSchema>;

const LiveBusSchema = Type.Object({
  plate: Type.String(),
  lat: Type.Number(),
  lng: Type.Number(),
  speed: Type.Number(),
  direction: Type.Number(),
  lastUpdate: Type.String(),
  routeCode: Type.String(),
  currentStopId: Type.Integer(),
  ignition: Type.Boolean(),
});

export const LiveDataResponseSchema = Type.Object({
  buses: Type.Array(LiveBusSchema),
  lineCode: Type.String(),
});

export type LiveDataResponse = Static<typeof LiveDataResponseSchema>;
