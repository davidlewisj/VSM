# Value Stream Mapping Web App

A modern, web-based value stream mapping tool for visualizing and optimizing business processes.

## Overview

This application enables teams to:
- Create and edit value stream maps collaboratively
- Document process steps with quantitative data (cycle time, wait time, WIP, etc.)
- Compare current-state vs future-state processes
- Export and share VSM diagrams

## Quick Start

### Fastest Way: Docker Compose

```bash
docker-compose up
```

### One-Command Preview

```bash
./scripts/preview.sh
```

This starts all services, sets up the database schema, and seeds demo data.

Then initialize the database in a new terminal:

```bash
docker-compose exec backend npm run db:setup
docker-compose exec backend npm run db:seed
```

Access the app at [http://localhost:3000](http://localhost:3000)

**Demo credentials:**
- Email: `demo@example.com`
- Password: `password123`

### Manual Setup

See [SETUP.md](SETUP.md) for detailed local development instructions.

## Architecture

### Backend
- **Framework**: Express.js + TypeScript
- **Database**: PostgreSQL with JSONB for flexible map storage
- **Auth**: JWT-based authentication
- **API**: RESTful endpoints for CRUD operations

### Frontend
- **Framework**: React 18 + TypeScript + Vite
- **Canvas**: Konva.js for diagram rendering and interaction
- **State Management**: React Context for auth and app state
- **Styling**: CSS with component-scoped styles

## Features (V1)

- ✅ User authentication (email/password)
- ✅ Multi-user support with role-based access
- ✅ Create, edit, delete value streams
- ✅ Visual canvas for process mapping
- ✅ Department and metadata tracking
- ✅ Current vs Future state toggle
- ✅ Persistent storage
- ✅ Responsive dashboard

## Project Structure

```
/backend          Express API server
/frontend         React web application
docker-compose.yml Local development with Docker
SETUP.md          Detailed setup instructions
```

## API Reference

[See SETUP.md](SETUP.md) for full API documentation

## Roadmap

- Phase 2: Enhanced canvas interactions (drag-drop, full connectors)
- Phase 3: Data fields and metrics computation
- Phase 4: UX improvements (undo/redo, templates)
- Phase 5: Analytics and integrations

## Development

```bash
# Backend development
cd backend
npm install
npm run db:setup
npm run dev

# Frontend development (separate terminal)
cd frontend
npm install
npm run dev
```

## Documentation

- [Setup Guide](SETUP.md) - Detailed installation and configuration
- [API Reference](SETUP.md#api-documentation) - REST API endpoints
- [Development](SETUP.md#local-development-without-docker) - Local development

---

**Status**: V1 - MVP Phase ✨  
**Built for**: Internal process improvement teams