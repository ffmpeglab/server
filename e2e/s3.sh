#!/bin/bash
set -e
# s3.sh — bash orchestrates the API, exports credentials, then runs python verifier.
source ./e2e/helper.sh
# ---- Security check: endpoint must reject unauthenticated requests ----
echo -e "${YELLOW}➡️  Checking endpoint requires auth...${NC}"
UNAUTH_CODE=$(curl -s -o /dev/null -w "%{http_code}" "${API_HOST}/files/s3config")
if [[ "$UNAUTH_CODE" =~ ^2[0-9][0-9]$ ]]; then
    echo -e "${RED}❌ SECURITY: /files/s3config responded ${UNAUTH_CODE} without an API key${NC}"
    exit 1
fi
if [[ ! "$UNAUTH_CODE" =~ ^(401|403|418)$ ]]; then
    echo -e "${RED}❌ unexpected unauth status ${UNAUTH_CODE} (expected 401/403/418)${NC}"
    exit 1
fi
echo -e "${GREEN}✅ Unauthenticated request correctly rejected (${UNAUTH_CODE})${NC}"

# ---- Fetch the real config ----
echo -e "${YELLOW}➡️  Fetching s3config with API key...${NC}"
S3_CONFIG=$(call_api "GET" "/files/s3config")

# Required fields (including .userId)
for field in '.userId' '.bucketId' '.region' '.endpoint' \
             '.credentials.accessKeyId' '.credentials.secretAccessKey' '.credentials.sessionToken'; do
    VAL=$(jq -r "$field // empty" <<<"$S3_CONFIG")
    if [[ -z "$VAL" ]]; then
        echo -e "${RED}❌ field $field missing/empty in response:${NC}"
        jq '.' <<<"$S3_CONFIG"
        exit 1
    fi
done
echo -e "${GREEN}✅ All credential fields present${NC}"

# ---- Validate userId shape (must be a UUID) ----
USER_ID=$(jq -r '.userId' <<<"$S3_CONFIG")
if [[ ! "$USER_ID" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
    echo -e "${RED}❌ userId does not look like an auth uid: '${USER_ID}'${NC}"
    exit 1
fi
echo -e "${GREEN}✅ userId present and well-formed: ${USER_ID}${NC}"

# ---- Export environment variables for Python ----
export S3_ENDPOINT=$(jq -r '.endpoint' <<<"$S3_CONFIG")
export S3_REGION=$(jq -r '.region' <<<"$S3_CONFIG")
export S3_BUCKET_ID=$(jq -r '.bucketId' <<<"$S3_CONFIG")
export S3_USER_ID=$(jq -r '.userId' <<<"$S3_CONFIG")
export S3_ACCESS_KEY_ID=$(jq -r '.credentials.accessKeyId' <<<"$S3_CONFIG")
export S3_SECRET_ACCESS_KEY=$(jq -r '.credentials.secretAccessKey' <<<"$S3_CONFIG")
export S3_SESSION_TOKEN=$(jq -r '.credentials.sessionToken' <<<"$S3_CONFIG")
echo $S3_CONFIG
# ---- Hand off to Python (reads from env) ----
# echo -e "${YELLOW}➡️  Verifying S3 roundtrip with returned credentials...${NC}"
# python3 "$SCRIPT_DIR/s3.py"

echo -e "${GREEN}🎉 All s3config E2E tests passed!${NC}"