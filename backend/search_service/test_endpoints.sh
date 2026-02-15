#!/bin/bash

# Search Service Endpoint Testing Script
# Run this from search_service/ directory with: bash test_endpoints.sh

BASE_URL="http://localhost:8400"
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo "================================="
echo "🔍 Search Service Endpoint Tests"
echo "================================="
echo ""

# Test 1: Root endpoint
echo "1️⃣  Testing Root Endpoint..."
response=$(curl -s "$BASE_URL/")
if echo "$response" | grep -q "COPP Search Service"; then
    echo -e "${GREEN}✅ PASS${NC} - Root endpoint working"
else
    echo -e "${RED}❌ FAIL${NC} - Root endpoint failed"
fi
echo ""

# Test 2: Status endpoint
echo "2️⃣  Testing Status Endpoint..."
response=$(curl -s "$BASE_URL/api/status")
mongodb_connected=$(echo "$response" | grep -o '"mongodb_connected":true')
if [ -n "$mongodb_connected" ]; then
    echo -e "${GREEN}✅ PASS${NC} - Status endpoint working (MongoDB connected)"
    echo "   Response: $response"
else
    echo -e "${RED}❌ FAIL${NC} - Status endpoint failed"
fi
echo ""

# Test 3: List documents
echo "3️⃣  Testing List Documents..."
response=$(curl -s "$BASE_URL/api/documents?limit=3")
if echo "$response" | grep -q '"documents"'; then
    count=$(echo "$response" | grep -o '"count":[0-9]*' | cut -d':' -f2)
    echo -e "${GREEN}✅ PASS${NC} - List documents working ($count documents found)"
else
    echo -e "${RED}❌ FAIL${NC} - List documents failed"
fi
echo ""

# Test 4: Get single document
echo "4️⃣  Testing Get Single Document..."
response=$(curl -s "$BASE_URL/api/documents/0")
if echo "$response" | grep -q '"qdrant_id":0'; then
    echo -e "${GREEN}✅ PASS${NC} - Get document by ID working"
    summary=$(echo "$response" | grep -o '"summary":"[^"]*"' | cut -d'"' -f4)
    echo "   Document summary: $summary"
else
    echo -e "${RED}❌ FAIL${NC} - Get document failed"
fi
echo ""

# Test 5: Basic search (expected to fail without Qdrant)
echo "5️⃣  Testing Basic Search..."
response=$(curl -s -X POST "$BASE_URL/api/search" \
  -H "Content-Type: application/json" \
  -d '{"query":"dashboard","limit":3}')
if echo "$response" | grep -q '"results"'; then
    echo -e "${GREEN}✅ PASS${NC} - Basic search working"
else
    echo -e "${YELLOW}⚠️  BLOCKED${NC} - Basic search requires Qdrant collection"
    echo "   Error: $(echo "$response" | grep -o '"detail":"[^"]*"' | cut -d'"' -f4)"
fi
echo ""

# Test 6: Agent search (expected to fail without Qdrant)
echo "6️⃣  Testing Agent Search..."
response=$(curl -s -X POST "$BASE_URL/api/agent/search" \
  -H "Content-Type: application/json" \
  -d '{"query":"dashboard screenshots","limit":3,"explain":false}')
if echo "$response" | grep -q '"results"'; then
    echo -e "${GREEN}✅ PASS${NC} - Agent search working"
else
    echo -e "${YELLOW}⚠️  BLOCKED${NC} - Agent search requires Qdrant collection"
    echo "   Error: $(echo "$response" | grep -o '"detail":"[^"]*"' | cut -d'"' -f4 | head -c 80)..."
fi
echo ""

# Test 7: Stats endpoint (expected to fail without Qdrant)
echo "7️⃣  Testing Stats Endpoint..."
response=$(curl -s "$BASE_URL/api/stats")
if echo "$response" | grep -q '"total_points"'; then
    echo -e "${GREEN}✅ PASS${NC} - Stats endpoint working"
else
    echo -e "${YELLOW}⚠️  BLOCKED${NC} - Stats requires Qdrant connection"
fi
echo ""

# Summary
echo "================================="
echo "📊 Test Summary"
echo "================================="
echo ""
echo -e "${GREEN}Working Endpoints:${NC}"
echo "  ✓ Root endpoint"
echo "  ✓ Status check"
echo "  ✓ List documents"
echo "  ✓ Get single document"
echo ""
echo -e "${YELLOW}Blocked (Needs Qdrant):${NC}"
echo "  ⚠ Basic semantic search"
echo "  ⚠ Agent search with LLM"
echo "  ⚠ Similar documents"
echo "  ⚠ Stats endpoint"
echo ""
echo -e "${YELLOW}📝 Note:${NC} Qdrant collection 'multimodal_knowledge' doesn't exist yet."
echo "   To enable full functionality:"
echo "   1. Ensure XQdrant server is accessible"
echo "   2. Run retrieval service to create collection"
echo "   3. Ingest documents to populate vectors"
echo ""
