# Value Stream Mapping Web App - Development Setup

## Quick Start with Docker

The easiest way to get started is using Docker Compose:

### One command (recommended)

```bash
./scripts/preview.sh
```

This starts all services, creates database tables, and seeds demo data.

```bash
# Start all services (PostgreSQL, Backend, Frontend)
docker-compose up

# The app will be available at:
# Frontend: http://localhost:3000
# Backend API: http://localhost:5000/api
```

On first run, you'll need to set up the database:

```bash
# In a new terminal, while containers are running
docker-compose exec backend npm run db:setup
docker-compose exec backend npm run db:seed
```

## Local Development (without Docker)

### Prerequisites
- Node.js 20+
- PostgreSQL 15+

### Setup Backend

```bash
cd backend

# Install dependencies
npm install

# Copy environment file and configure
cp .env.example .env
# Edit .env with your database credentials

# Setup database
npm run db:setup

# Seed with sample data
npm run db:seed

# Start development server
npm run dev
```

Backend will run on `http://localhost:5000`

### Setup Frontend

```bash
cd frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

Frontend will run on `http://localhost:3000`

## Demo Credentials

After seeding the database, you can log in with:
- **Email**: demo@example.com
- **Password**: password123

## Project Structure

```
/workspaces/VSM/
├── backend/                  # Express.js + TypeScript backend
│   ├── src/
│   │   ├── db/              # Database setup and connection
│   │   ├── middleware/      # Auth and error handling
│   │   ├── models/          # Database models
│   │   ├── routes/          # API routes
│   │   └── index.ts         # Main server file
│   └── package.json
├── frontend/                # React + TypeScript frontend
│   ├── src/
│   │   ├── components/      # Reusable components
│   │   ├── pages/           # Page components
│   │   ├── hooks/           # Custom React hooks
│   │   ├── services/        # API service layer
│   │   ├── types/           # TypeScript type definitions
│   │   ├── styles/          # CSS stylesheets
│   │   ├── App.tsx          # Main app component
│   │   └── main.tsx         # Entry point
│   └── package.json
├── docker-compose.yml       # Multi-service Docker setup
└── README.md               # This file
```

## API Documentation

### Authentication

#### Register
```
POST /api/auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "name": "User Name",
  "password": "password123"
}

Response:
{
  "user": {
    "id": 1,
    "email": "user@example.com",
    "name": "User Name",
    "role": "editor"
  },
  "token": "eyJhbGci..."
}
```

#### Login
```
POST /api/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "password123"
}

Response:
{
  "user": { ... },
  "token": "eyJhbGci..."
}
```

### Value Streams

All endpoints require `Authorization: Bearer {token}` header

#### Get All Value Streams
```
GET /api/value-streams
```

#### Get Single Value Stream
```
GET /api/value-streams/{id}
```

#### Create Value Stream
```
POST /api/value-streams
{
  "name": "New patient intake",
  "description": "Process flow for new patients",
  "department": "Operations"
}
```

#### Update Value Stream
```
PUT /api/value-streams/{id}
{
  "name": "Updated name",
  "map_json": { ... }
}
```

#### Delete Value Stream
```
DELETE /api/value-streams/{id}
```

#### Duplicate Value Stream
```
POST /api/value-streams/{id}/duplicate
{
  "newName": "Future State - Patient Intake",
  "isCurrentState": false
}
```

## V1 Features

✅ Multi-user support with authentication
✅ Create and manage value streams
✅ Visual canvas with Konva.js
✅ Edit value stream properties
✅ Persistent storage in PostgreSQL
✅ Current vs Future state tracking
✅ Responsive dashboard interface

## Upcoming Phases

### Phase 2: Canvas Enhancements
- Drag-and-drop step creation
- Full connection drawing
- Step selection and deletion
- Zoom and pan controls

### Phase 3: Metrics & Data Fields
- Cycle time, wait time, WIP inputs
- Defect rate tracking
- Owner/role assignment
- Computed metrics display

### Phase 4: UX Polish
- Undo/redo functionality
- Alignment guides
- Templates for common processes
- Activity logs

### Phase 5: Analytics & Integration
- Current vs future state comparison
- Performance metrics dashboard
- Export to CSV/PDF
- Optional integrations

## Environment Variables

### Backend (.env)
```
NODE_ENV=development
PORT=5000
DATABASE_URL=postgresql://vsm_user:vsm_password@localhost:5432/vsm_db
JWT_SECRET=your_super_secret_jwt_key_change_in_production
JWT_EXPIRES_IN=7d
```

### Frontend (.env.local)
```
VITE_API_URL=http://localhost:5000/api
```

## Troubleshooting

### Database connection issues
- Ensure PostgreSQL is running (`docker-compose ps`)
- Check `DATABASE_URL` in `.env`
- Run database setup: `npm run db:setup`

### Backend won't start
- Clear node_modules and reinstall: `rm -rf node_modules && npm install`
- Check port 5000 isn't already in use

### Frontend won't start
- Clear node_modules and reinstall
- Check port 3000 isn't already in use
- Check browser console for errors

## License

Internal use only
