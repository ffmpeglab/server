#!/bin/bash
set -e
source ./e2e/helper.sh
AUDIO_YML=$(cat ./sdk/yaml/examples/audio.yaml)
TRANSPILE_PAYLOAD=$(jq -n --arg yml "$AUDIO_YML" '{yml: $yml}')

RESPONSE=$(call_api "POST" "/pipeline/transpile" "$TRANSPILE_PAYLOAD")

echo $RESPONSE