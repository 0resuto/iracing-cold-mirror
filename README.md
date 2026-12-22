# iRacing Telemetry Analytics

![Python](https://img.shields.io/badge/Python-3.12+-blue.svg)
![FastAPI](https://img.shields.io/badge/FastAPI-0.100+-00a393.svg)
![React](https://img.shields.io/badge/React-19-61dafb.svg)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791.svg)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED.svg)

![Dashboard Preview](https://cloud.markyarovikov.ru/apps/files_sharing/publicpreview/xypexLCq4NYbQya?file=/&fileId=29847&x=2560&y=1440&a=true&etag=fc7ef136decf81df5d484ce4506a1473)

A telemetry analytics platform for iRacing. 
This project collects live telemetry data from iRacing, stores historic sessions in a relational database, and provides a web interface for lap analysis and data visualization.

## Features
- **Asynchronous Telemetry Import**: The server processes large `.ibt` binary files using FastAPI BackgroundTasks to prevent HTTP proxy timeouts. The client agent polls a dedicated status endpoint to retrieve real-time parsing progress.
- **Data Pipeline**: The parser extracts binary telemetry, calculates wheel physics (slip angles, acceleration vectors), and bulk-inserts data into PostgreSQL using SQLAlchemy to ensure high throughput.
- **Live Telemetry Streaming**: Real-time car telemetry streaming directly from the iRacing simulator via WebSocket, visualized using the [cold-mirror-widgets](https://github.com/0resuto/cold-mirror-widgets) component library.
- **Autonomous Telemetry Simulator Studio**: Embedded multi-class racing simulation engine (GTP, LMP2, GT3, GT4) and Tkinter desktop studio with dynamic weather, pit stop routines, analog pedal inputs, safety car and hazard controls for offline development and testing without iRacing.
- **Session Auto-Sync**: Background Python agent that uses `watchdog` to monitor directory changes and automatically upload new `.ibt` telemetry files upon session completion.
- **Delta Analysis**: Server-side time delta calculations between current lap and reference lap telemetry points by mapping distance percentages.
- **API Security**: Token-based authorization for session upload endpoints and WebSocket connections.
- **System Monitoring**: Endpoints providing server status, storage metrics, and database row counts.

## System Architecture

The project uses a decoupled Client-Server architecture:

```mermaid
%%{init: {
  'theme': 'base',
  'flowchart': { 'curve': 'basis', 'nodeSpacing': 45, 'rankSpacing': 65, 'wrap': true },
  'themeVariables': {
    'fontSize': '14px',
    'primaryColor': '#37474F',
    'primaryTextColor': '#ffffff',
    'primaryBorderColor': '#78909C',
    'lineColor': '#90A4AE',
    'secondaryColor': '#37474F',
    'tertiaryColor': '#37474F'
  }
}}%%
flowchart LR
    subgraph Client["iRacing Client Machine"]
        direction TB
        Sim(["iRacing Simulator"])
        IBT[/".ibt Telemetry Files"/]
        Agent["Sync Agent<br/>agent.py"]
        Live["Live Reader<br/>service.py"]

        Sim -->|Generates| IBT
        Sim -->|Shared Memory| Live
        IBT -->|Watches| Agent
    end

    subgraph Server["Server Infrastructure"]
        direction TB
        Proxy["Nginx Proxy<br/>Port 8080"]
        API["FastAPI Backend<br/>REST & WebSockets"]
        UI["React Dashboard<br/>Live Widgets & History"]
        DB[("PostgreSQL<br/>Relational DB")]
        Redis[("Redis Cache<br/>Pub/Sub")]

        Proxy <-->|"/api & /ws"| API
        Proxy -->|Serves App| UI
        API <-->|ORM Read/Write| DB
        API <-->|Pub/Sub Cache| Redis
    end

    Agent -->|HTTP POST batch| Proxy
    Live <-->|WebSocket stream| Proxy

    classDef core fill:#1565C0,stroke:#90CAF9,stroke-width:1.5px,color:#ffffff
    classDef bridge fill:#E65100,stroke:#FFCC80,stroke-width:1.5px,color:#ffffff
    classDef app fill:#2E7D32,stroke:#A5D6A7,stroke-width:1.5px,color:#ffffff
    classDef diskstore fill:#AD1457,stroke:#F48FB1,stroke-width:1.5px,color:#ffffff
    classDef memstore fill:#F57F17,stroke:#FFE082,stroke-width:1.5px,color:#ffffff

    class Sim,Live core
    class Proxy,Agent,IBT bridge
    class UI,API app
    class DB diskstore
    class Redis memstore

    style Client fill:none,stroke:#78909C,stroke-width:1px,color:#90A4AE
    style Server fill:none,stroke:#78909C,stroke-width:1px,color:#90A4AE
```

## Project Structure

```text
iracing-telemetry/
├── alembic/                 # Database migration scripts
├── data/                    # Track definitions (JSON configs)
├── deploy/                  # Production Docker deployment files & entrypoint
├── dev/                     # Developer tools & dev control panel (dev/run_dev.bat)
├── frontend/                # React 19 web application (Vite + Nginx)
├── scripts/                 # Client agents, simulator studio & CLI runner
├── src/
│   └── telemetry/           # Main FastAPI backend package
│       ├── api/             # REST API routes and schemas
│       ├── collector/       # Live memory reader, sim adapter & Redis streamer
│       ├── db/              # SQLAlchemy models and database setup
│       ├── services/        # Core business logic (delta math, ibt import)
│       ├── simulator/       # Multi-class physics simulation & domain models
│       └── tracks/          # Track registry, schema & layout helpers
├── tests/                   # Pytest suite (Backend APIs, Simulators & Importers)
├── docker-compose.yml       # Production infrastructure orchestrator
├── pyproject.toml           # Python dependencies & tooling config (hatchling)
├── README.md
├── run.bat                  # Client Control Panel (Gaming PC)
└── setup.bat                # 1-click initial environment setup
```

## Tech Stack
- **Backend**: Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic
- **Database / Cache**: PostgreSQL 16, Redis Alpine
- **Frontend**: React 19, Vite, Zustand, [cold-mirror-widgets](https://github.com/0resuto/cold-mirror-widgets), Recharts, Tailwind CSS
- **Proxy / Web Server**: Nginx
- **Telemetry Parsing**: pyirsdk, PyYAML
- **Testing**: Pytest, Vitest, React Testing Library, unittest.mock

---

## Getting Started

### Prerequisites
- Python 3.12+
- Node.js & npm *(Optional: only needed for local frontend development)*
- Docker Desktop *(Optional: only needed for local server development)*

### Step 1: Initial Setup (Run Once)
Double-click **`setup.bat`** in the root folder.
This automatically configures Python `venv`, installs backend/frontend dependencies, and creates `.env`.

Then open `.env` and fill in the secrets you need for local development:
- `ADMIN_PASSWORD` (plain text, development only) or `ADMIN_PASSWORD_HASH` — admin login;
- `JWT_SECRET_KEY` — token signing (`python -c "import secrets; print(secrets.token_urlsafe(48))"`);
- `API_KEY` — required for live telemetry publishing over WebSocket (`/api/v1/ws/telemetry/publish`).

### Step 2: Running the Platform

- **For Gaming PC (Client Agents)**:
  Double-click **`run.bat`** to launch the Client Control Panel. You can run file sync, live streaming, check server connectivity, or enable silent Windows autostart.

- **For Local Full-Stack Development & Simulation**:
  Double-click **`dev/run_dev.bat`** to launch the Developer Panel (runs Docker Postgres/Redis, FastAPI with auto-reload, Vite dev server, pytest, and the all-in-one telemetry simulator studio).

  Alternatively, launch the Simulator Studio GUI directly:
  ```bash
  python scripts/simulator_gui.py
  ```

### Backend development with uv

Python dependencies are locked in `uv.lock`; CI and the Docker image install exactly these versions (`uv sync --frozen`). For local backend work:

```bash
uv sync --extra dev
uv run pytest
uv run ruff check .
uv run mypy src
```

After changing dependencies run `uv lock` and commit the updated `uv.lock`; `uv lock --check` runs in CI.

---

## Production Deployment

Deploy the entire server stack (PostgreSQL, Redis, FastAPI Backend, React Frontend with Nginx) to your server with a single command:

```bash
docker compose up -d --build
```

The frontend is published on `127.0.0.1:8080` only, so the dashboard is reachable locally on the server at `http://127.0.0.1:8080` and publicly through a TLS-terminating reverse proxy on the host (see [Reverse proxy and HTTPS](#reverse-proxy-and-https)). All containers run with `no-new-privileges`.

### Required environment variables (`.env`)

Compose starts the API with `ENV=production`, so it refuses to boot with weak or missing secrets. Create `.env` in the project root (never commit it; restrict it with `chmod 600 .env`) with at least:

```env
POSTGRES_PASSWORD=<strong-url-safe-password>
API_KEY=<python -c "import secrets; print(secrets.token_urlsafe(32))">
JWT_SECRET_KEY=<python -c "import secrets; print(secrets.token_urlsafe(48))">
ADMIN_PASSWORD_HASH=<python -c "from telemetry.api.security import get_password_hash; print(get_password_hash('your-password'))">
```

Optional: `ADMIN_USERNAME` (default `admin`), `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` for the AI lap coach, `FRONTEND_PORT` (default `8080`).

The `.env` file is read by Docker Compose on the host and passed to the `api` container as environment variables. It never leaves the server and is not baked into images; treat host root access as access to the secrets.

### Reverse proxy and HTTPS

TLS is not terminated inside the compose stack. Put a reverse proxy with a certificate on the host in front of `127.0.0.1:8080`:

- an example nginx server block (TLS via certbot, HTTP → HTTPS 301 redirect, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, a commented-out HSTS header to enable once HTTPS is confirmed, WebSocket upgrade headers and upload/timeout limits matching the app) lives in [`deploy/nginx-host.example.conf`](deploy/nginx-host.example.conf);
- keep the compose port bound to localhost — the app must not be exposed directly on port 8080;
- the proxy must pass `X-Real-IP` / `X-Forwarded-For` (used by the login rate limiter) and `X-Forwarded-Proto`, and allow large uploads (`client_max_body_size 1000m`) and long-lived WebSocket connections (`proxy_read_timeout 86400s`).

### Secret rotation

Secrets live only in `.env` on the server. Rotation is manual; after changing `.env` recreate the affected containers with `docker compose up -d` (`docker compose restart` does not reload `.env`):

| Secret | How to rotate | Effect |
| --- | --- | --- |
| `JWT_SECRET_KEY` | Generate a new value (`secrets.token_urlsafe(48)`), update `.env`, `docker compose up -d` | All issued admin tokens become invalid; log in again |
| `ADMIN_PASSWORD_HASH` | Generate a new hash with `get_password_hash('new-password')` (see above), update `.env`, `docker compose up -d` | Next login requires the new password; old tokens stay valid until they expire (max 24 h) or `JWT_SECRET_KEY` is rotated |
| `API_KEY` | Generate a new value, update `.env` on the server **and** in the gaming PC `.env` (sync agent / live streamer), `docker compose up -d` | Old key stops working for uploads and telemetry publishing |
| `POSTGRES_PASSWORD` | `docker compose exec postgres psql -U "${POSTGRES_USER:-iracing}" -c "ALTER USER \"${POSTGRES_USER:-iracing}\" WITH PASSWORD 'new-strong-url-safe-password';"`, update `.env`, `docker compose up -d` | Database connections are recreated with the new password (use a URL-safe password: it is embedded in `DATABASE_URL`) |
| `LLM_API_KEY` | Replace the key in `.env`, `docker compose up -d` | AI lap coach starts using the new key immediately |

### Connecting Gaming PC to Remote Server
1. On your Gaming PC, configure `SERVER_URL` (use your HTTPS proxy URL) and `API_KEY` in `.env` (the same key as on the server):
   ```env
   SERVER_URL=https://racing.example.com
   API_KEY=your_secret_api_key
   ```
   *(Tip: Generate a random key via `python -c "import secrets; print(secrets.token_hex(16))"`)*

2. Double-click `run.bat` and select `[4]` or `[6]` to enable silent background autostart on Windows boot.

---

## Authentication & Authorization

The backend uses a single-admin model:

| Access | Endpoints |
| --- | --- |
| Public (read-only) | History, sessions, laps, tracks, system status `GET` endpoints and the live telemetry stream `WS /api/v1/ws/telemetry/live` |
| Public, rate-limited | `POST /api/v1/auth/login` |
| Admin JWT (`Authorization: Bearer <token>`) | `GET /api/v1/auth/me`, `POST /api/v1/ai/analyze-lap`, `DELETE /api/v1/sessions/{id}` |
| API key (`X-API-Key`) | `POST /api/v1/sessions/upload`, telemetry publishing `WS /api/v1/ws/telemetry/publish` |

- In development (`ENV` unset or `development`) uploads are allowed without `API_KEY`; the publisher WebSocket always requires a configured key, and production refuses to start without `API_KEY`.

- The single admin account is configured via `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH` (bcrypt). Plaintext `ADMIN_PASSWORD` is development-only and is rejected when `ENV=production`. `JWT_SECRET_KEY` signs HS256 tokens.
- `POST /api/v1/auth/login` issues a JWT with a 24-hour TTL; `GET /api/v1/auth/me` validates it. The frontend stores the token in `localStorage` (zustand persist key `iracing_telemetry_auth`) and calls `/auth/me` on load. Logout clears local state only, since JWTs are stateless and remain valid until expiry.
- Brute-force protection: at most 5 failed login attempts per client IP + username within 5 minutes (tracked in Redis). Further attempts return `429` with a `Retry-After` header, regardless of whether the password is correct. A successful login resets the counter. If Redis is unavailable, rate limiting is skipped and a warning is logged (fail-open). The client IP is taken from `X-Real-IP`, falling back to the first `X-Forwarded-For` entry, then the socket peer address. These headers are trusted: the bundled frontend nginx overwrites `X-Real-IP` and the API port is not published, so never expose the API directly; any additional upstream proxy must set these headers itself.
- Read endpoints are intentionally public for a personal dashboard. TLS is not terminated by the application and should be terminated at the reverse proxy.

## License
This project is licensed under the MIT License - see the LICENSE file for details.
