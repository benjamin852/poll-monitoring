#!/bin/bash
################################################################################
# Start Axelar Poll Monitor
################################################################################

cd "$(dirname "$0")"

echo "🚀 Starting Axelar Poll Monitor..."
echo ""

# Build if needed
if [ ! -d "dist" ]; then
    echo "📦 Building TypeScript..."
    npm run build
    echo ""
fi

# Run monitor
npm start

