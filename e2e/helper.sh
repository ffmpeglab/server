
# Helper: call API and check HTTP status (2xx = success)
call_api() {
    local method="$1"
    local endpoint="$2"
    local data="${3:-}"
    local url="${API_HOST}${endpoint}"
    local response_file=$(mktemp)
    local http_code

    echo -e "${YELLOW}📡 ${method} ${url}${NC}" >&2

    if [[ -n "$data" ]]; then
        http_code=$(curl -s -w "%{http_code}" -o "$response_file" -X "$method" \
            -H "Authorization: Bearer ${API_KEY}" \
            -H "Content-Type: application/json" \
            -d "$data" "$url" 2>/dev/null)
    else
        http_code=$(curl -s -w "%{http_code}" -o "$response_file" -X "$method" \
            -H "Authorization: Bearer ${API_KEY}" \
            -H "Content-Type: application/json" \
            "$url" 2>/dev/null)
    fi

    # Debug: print response body if DEBUG=1
    if [[ "$DEBUG" -eq 1 ]]; then
        echo -e "${YELLOW}🐞 DEBUG: Response body (${http_code}):${NC}" >&2
        cat "$response_file" >&2
        echo "" >&2
    fi

    # Check for 2xx status
    if [[ ! "$http_code" =~ ^2[0-9][0-9]$ ]]; then
        echo -e "${RED}❌ Request failed: ${method} ${endpoint} → HTTP ${http_code}${NC}" >&2
        echo -e "${RED}Response body:${NC}" >&2
        cat "$response_file" >&2
        rm -f "$response_file"
        exit 1
    fi

    # Output the response body
    cat "$response_file"
    rm -f "$response_file"
}

# Helper: extract JSON value with jq, fallback to empty string
extract_json() {
    local json="$1"
    local key="$2"
    # Check if the input is valid JSON
    if echo "$json" | jq empty 2>/dev/null; then
        echo "$json" | jq -r "$key // empty" 2>/dev/null || echo ""
    else
        # If not JSON, try to treat as plain ID (if key is ".id")
        if [[ "$key" == ".id" ]]; then
            # Check if it's a simple UUID-like string
            if [[ "$json" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
                echo "$json"
            else
                echo ""
            fi
        else
            echo ""
        fi
    fi
}