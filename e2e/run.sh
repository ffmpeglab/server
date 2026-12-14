#!/bin/bash
set -e
# Colours
export RED='\033[0;31m'
export GREEN='\033[0;32m'
export YELLOW='\033[1;33m'
export NC='\033[0m'

# Enable debug output if DEBUG env var is set
export DEBUG=${DEBUG:-0}

# Ensure required env vars
: "${API_HOST:?API_HOST not set}"
: "${API_KEY:?API_KEY not set}"

# Ensure jq and ffprobe are available
if ! command -v jq &> /dev/null; then
    echo -e "${RED}❌ jq not found. Please install jq.${NC}"
    exit 1
fi



# Run E2E tests (they will exit on failure)
./e2e/render.sh
./e2e/s3.sh
./e2e/pipelines.sh

echo -e "${GREEN}🎉 All E2E tests passed!${NC}"