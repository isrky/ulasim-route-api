#!/bin/sh
set -e

# Bounding box for Denizli metropolitan area
BBOX="28.50,37.20,29.50,38.20"
DATA_DIR="$(pwd)/data"
TURKEY_PBF="$DATA_DIR/turkey-latest.osm.pbf"
DENIZLI_PBF="$DATA_DIR/denizli.osm.pbf"

mkdir -p "$DATA_DIR"

if [ ! -f "$TURKEY_PBF" ]; then
  echo "Downloading turkey-latest.osm.pbf..."
  curl -L -o "$TURKEY_PBF" "https://download.geofabrik.de/europe/turkey-latest.osm.pbf"
else
  echo "turkey-latest.osm.pbf already exists. Skipping download."
fi

echo "Extracting Denizli bounding box ($BBOX) using stefanb/osmium-tool..."
docker run --rm -v "$DATA_DIR:/data" stefanb/osmium-tool \
  osmium extract -b "$BBOX" "/data/turkey-latest.osm.pbf" -o "/data/denizli.osm.pbf" --overwrite

echo "Extraction complete! File saved to $DENIZLI_PBF"
