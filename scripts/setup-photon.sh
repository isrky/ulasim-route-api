#!/bin/sh
set -e

BBOX="28.90,37.65,29.20,37.85"
DATA_DIR="$(pwd)/data"
TURKEY_PBF="$DATA_DIR/turkey-latest.osm.pbf"
DENIZLI_PBF="$DATA_DIR/denizli.osm.pbf"
PHOTON_DATA_DIR="$DATA_DIR/photon-data"
NOMINATIM_PORT=5433
NOMINATIM_PASSWORD="photon_import"

mkdir -p "$DATA_DIR"

# Cleanup trap — always remove temp container and volume on exit
cleanup() {
  echo "Cleaning up temporary Nominatim container and volume..."
  docker stop temp-nominatim 2>/dev/null || true
  docker rm temp-nominatim 2>/dev/null || true
  docker volume rm temp-nominatim-data 2>/dev/null || true
}
trap cleanup EXIT

if [ ! -f "$TURKEY_PBF" ]; then
  echo "Downloading turkey-latest.osm.pbf..."
  curl -L -o "$TURKEY_PBF" "https://download.geofabrik.de/europe/turkey-latest.osm.pbf"
fi

if [ ! -f "$DENIZLI_PBF" ]; then
  echo "Extracting Denizli bounding box ($BBOX) using stefanb/osmium-tool..."
  docker run --rm -v "$DATA_DIR:/data" stefanb/osmium-tool \
    osmium extract -b "$BBOX" "/data/turkey-latest.osm.pbf" -o "/data/denizli.osm.pbf" --overwrite
fi

echo "Step 1: Starting temporary Nominatim database to import OSM data..."
docker run --name temp-nominatim \
  -e PBF_PATH=/nominatim/osm/denizli.osm.pbf \
  -e NOMINATIM_PASSWORD="$NOMINATIM_PASSWORD" \
  -v "$DENIZLI_PBF":/nominatim/osm/denizli.osm.pbf:ro \
  -v temp-nominatim-data:/var/lib/postgresql/14/main \
  -p "${NOMINATIM_PORT}:5432" \
  -d mediagis/nominatim:14

echo "Waiting for Nominatim to become ready (this will take time to build the index)..."

# Wait for PostgreSQL to accept connections first
while ! docker exec temp-nominatim pg_isready -U nominatim -d nominatim; do
  sleep 5
done

# Then wait for the Nominatim HTTP API to be fully ready (import complete)
echo "Waiting for Nominatim import to complete..."
while ! curl -sf "http://localhost:${NOMINATIM_PORT}" >/dev/null 2>&1 && \
      ! docker exec temp-nominatim curl -sf "http://localhost:8080/status" >/dev/null 2>&1; do
  sleep 15
  echo "  Still importing..."
done
echo "Nominatim import complete and ready!"

echo "Step 2: Exporting from Nominatim to Photon..."
mkdir -p "$PHOTON_DATA_DIR"

# Run photon with nominatim-import, connecting to the mapped port
docker run --rm --network host \
  -v "$PHOTON_DATA_DIR":/photon/photon_data \
  komoot/photon:latest -nominatim-import -host 127.0.0.1 -port "$NOMINATIM_PORT" -database nominatim -user nominatim -password "$NOMINATIM_PASSWORD"

echo "Photon index successfully built in $PHOTON_DATA_DIR!"
echo "You can now run 'docker-compose up -d' to start Photon."
