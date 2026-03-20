import type { FastifyInstance } from 'fastify';
import { SearchRequestSchema, type SearchRequest, SearchResponseSchema } from '../schemas/search.schema.js';
import { getLogger } from '../../utils/logger.js';
import { AppError } from '../../utils/errors.js';

interface PhotonFeature {
    geometry: {
        coordinates: [number, number]; // [lng, lat]
        type: string;
    };
    type: string;
    properties: {
        osm_id?: number;
        osm_type?: string;
        county?: string;
        country?: string;
        city?: string;
        state?: string;
        name?: string;
        street?: string;
        housenumber?: string;
        postcode?: string;
        osm_key?: string;
        osm_value?: string;
        district?: string;
        locality?: string;
    };
}

interface PhotonResponse {
    features: PhotonFeature[];
    type: string;
}

export async function searchRoutes(fastify: FastifyInstance): Promise<void> {
    const log = getLogger();

    fastify.get<{ Querystring: SearchRequest }>(
        '/api/search',
        {
            schema: {
                tags: ['search'],
                summary: 'Autocomplete search for locations, addresses, and POIs via Photon',
                querystring: SearchRequestSchema,
                response: {
                    200: SearchResponseSchema,
                },
            },
        },
        async (request, _reply) => {
            const { q } = request.query;

            try {
                const baseUrl = process.env.PHOTON_URL || 'http://photon:2322';
                const url = new URL('/api', baseUrl);
                url.searchParams.set('q', q);
                url.searchParams.set('limit', '10');
                // Geo-bias towards Denizli city center
                url.searchParams.set('lat', '37.77');
                url.searchParams.set('lon', '29.09');
                url.searchParams.set('location_bias_scale', '0.5');

                const response = await fetch(url.toString());

                if (!response.ok) {
                    log.error({ status: response.status }, 'Photon API returned an error');
                    throw new AppError('Location search service is currently unavailable.', 503, 'SERVICE_UNAVAILABLE');
                }

                const data = (await response.json()) as PhotonResponse;

                const results = data.features.map((feature) => {
                    const props = feature.properties;

                    // Build a sensible address string
                    const addressParts = [];
                    if (props.street) {
                        addressParts.push(props.housenumber ? `${props.street} ${props.housenumber}` : props.street);
                    }
                    if (props.district || props.locality) {
                        addressParts.push(props.district || props.locality);
                    }
                    if (props.city || props.county) {
                        addressParts.push(props.city || props.county);
                    }

                    const addressStr = addressParts.join(', ');

                    // Photon returns [lng, lat]
                    const [lng, lat] = feature.geometry.coordinates;

                    return {
                        name: props.name || addressStr || 'Unknown Location',
                        address: addressStr || undefined,
                        lat,
                        lng,
                        type: props.osm_key,
                        class: props.osm_value,
                    };
                });

                // Filter out results that don't have valid coordinates
                const validResults = results.filter((r) => !isNaN(r.lat) && !isNaN(r.lng));

                return { results: validResults };
            } catch (error) {
                if (error instanceof AppError) throw error;
                log.error({ error: String(error) }, 'Failed to fetch from Photon');
                throw new AppError('Failed to process search request', 500, 'INTERNAL_ERROR');
            }
        },
    );
}
