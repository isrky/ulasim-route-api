import type { FastifyInstance } from 'fastify';
import { SearchRequestSchema, type SearchRequest, SearchResponseSchema } from '../schemas/search.schema.js';
import { getLogger } from '../../utils/logger.js';
import { AppError } from '../../utils/errors.js';

interface NominatimResult {
    place_id: number;
    licence: string;
    osm_type: string;
    osm_id: number;
    lat: string;
    lon: string;
    class: string;
    type: string;
    place_rank: number;
    importance: number;
    addresstype: string;
    name: string;
    display_name: string;
    address?: Record<string, string>;
    boundingbox: string[];
}

export async function searchRoutes(fastify: FastifyInstance): Promise<void> {
    const log = getLogger();

    fastify.get<{ Querystring: SearchRequest }>(
        '/api/search',
        {
            schema: {
                tags: ['search'],
                summary: 'Search for locations, addresses, and POIs',
                querystring: SearchRequestSchema,
                response: {
                    200: SearchResponseSchema,
                },
            },
        },
        async (request, _reply) => {
            const { q } = request.query;

            try {
                // We use localhost locally, or adjust to Nominatim container port when inside docker
                // Usually, fastify runs inside the same docker network or locally while exposing ports.
                // Assuming API runs locally or via docker-compose networking it should be: http://nominatim:8080/search
                // Or if running directly on host: http://localhost:8080/search
                // We'll try nominatim hostname first, if it fails due to dns we could fallback to localhost, but hardcoding
                // to localhost is best if fastify is running outside of docker.
                // We'll prioritize `process.env.NOMINATIM_URL` if it exists.
                const baseUrl = process.env.NOMINATIM_URL || 'http://localhost:8080';
                const url = new URL('/search', baseUrl);
                url.searchParams.set('q', q);
                url.searchParams.set('format', 'jsonv2');
                url.searchParams.set('addressdetails', '1');
                url.searchParams.set('limit', '10');

                const response = await fetch(url.toString());

                if (!response.ok) {
                    log.error({ status: response.status }, 'Nominatim API returned an error');
                    throw new AppError('Location search service is currently unavailable.', 503, 'SERVICE_UNAVAILABLE');
                }

                const data = (await response.json()) as NominatimResult[];

                const results = data.map((item) => {
                    let addressStr = undefined;

                    if (item.address) {
                        // Build a sensible address string excluding the exact name if it matches
                        const parts = [];
                        if (item.address.road) parts.push(item.address.road);
                        if (item.address.suburb) parts.push(item.address.suburb);
                        if (item.address.city || item.address.town || item.address.village) {
                            parts.push(item.address.city || item.address.town || item.address.village);
                        }
                        addressStr = parts.join(', ');
                    }

                    return {
                        name: item.name || item.display_name.split(',')[0],
                        address: addressStr || item.display_name,
                        lat: parseFloat(item.lat),
                        lng: parseFloat(item.lon),
                        type: item.type,
                        class: item.class,
                    };
                });

                return { results };
            } catch (error) {
                log.error({ error: String(error) }, 'Failed to fetch from Nominatim');
                throw new AppError('Failed to process search request', 500, 'INTERNAL_ERROR');
            }
        },
    );
}
