#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "Starting services..."
docker compose up -d --build

echo "Waiting for database to be ready..."
docker compose exec -T backend npm run db:setup

echo "Seeding demo data..."
docker compose exec -T backend npm run db:seed

echo "Preview is ready:"
echo "- Frontend: http://localhost:3000"
echo "- Backend:  http://localhost:5000/api"
echo "- Demo login: demo@example.com / password123"
