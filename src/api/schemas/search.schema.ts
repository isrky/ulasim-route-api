import { Type, type Static } from '@sinclair/typebox';

export const SearchRequestSchema = Type.Object({
    q: Type.String({ minLength: 2, description: 'The search query' }),
});

export type SearchRequest = Static<typeof SearchRequestSchema>;

const SearchResultSchema = Type.Object({
    name: Type.String(),
    address: Type.Optional(Type.String()),
    lat: Type.Number(),
    lng: Type.Number(),
    type: Type.Optional(Type.String()),
    class: Type.Optional(Type.String()),
});

export const SearchResponseSchema = Type.Object({
    results: Type.Array(SearchResultSchema),
});

export type SearchResponse = Static<typeof SearchResponseSchema>;
