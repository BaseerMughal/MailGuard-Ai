# MailGuard AI — Agentic AI Email Intelligence & WhatsApp Notification System

**MailGuard AI** is a full-stack Agentic AI semester project built with **React + TypeScript + Tailwind CSS**, **FastAPI + SQLAlchemy + Alembic**, **LangGraph + Google Gemini API**, **Gmail API (OAuth 2.0 Read-Only)**, **APScheduler**, and the **Official Meta WhatsApp Cloud API**.

It monitors a user's Gmail **Inbox and Spam** folders, analyzes every new message through a **6-agent LangGraph workflow**, distinguishes Critical/High/Medium/Low/Suspicious emails, rescues legitimate important emails mistakenly placed in Spam, extracts meetings/conferences/deadlines in `Asia/Karachi` (configurable), schedules automated reminders, and delivers real WhatsApp alerts.

---

## Architecture & Multi-Agent Workflow (LangGraph)

MailGuard AI orchestrates **six specialized agents** using a conditional `StateGraph` in [`backend/app/workflows/email_workflow.py`](backend/app/workflows/email_workflow.py) powered by a single configurable Gemini model (`GEMINI_MODEL`, default `gemini-3.5-flash-lite`) with strict Pydantic JSON validation and prompt-injection defense (`<untrusted_email_data>` fencing):

```text
Gmail API (Inbox & Spam)
         │
         ▼
1. Email Monitoring Agent       (Deduplication via ProcessedEmails + content hash)
         │
         ▼
2. Email Understanding Agent    (Topic, sender context, purpose, concise summary, action check)
         │
         ▼
3. Importance & Spam Agent      (5-tier classification, phishing defense, Spam false-positive rescue)
         │
         ├── [Has Event / Deadline / High / Critical & NOT Suspicious]
         │         ▼
         │   4. Event Extraction Agent (Dates/times/locations/URLs in user TZ; never invents dates)
         │         │
         ▼         ▼
5. Validation & Decision Agent  (Validates formats, detects duplicate/updated/cancelled events, decides route)
         │
         ├── [Meets alert policy / Suspicious / Rescued Spam / Event Changed]
         │         ▼
         │   6. WhatsApp Notification Agent (Official Meta Cloud API + Reminder scheduling)
         │
         └── [Below threshold]
                   ▼
             Save to Database + Sync Reminders
```

### Responsibilities of Each Agent
1. **Email Monitoring Agent** ([`monitoring_agent.py`](backend/app/agents/monitoring_agent.py)): Tracks Gmail message IDs and content hashes in `processed_emails`, enforces idempotency, records attachment metadata without downloading/executing files, and preserves `historyId` checkpoints (ready for future Gmail Pub/Sub).
2. **Email Understanding Agent** ([`understanding_agent.py`](backend/app/agents/understanding_agent.py)): Uses Gemini structured outputs (`EmailUnderstandingOutput`) to summarize the email, identify sender context, purpose, action requirements, and event/deadline signals.
3. **Importance & Spam Intelligence Agent** ([`importance_agent.py`](backend/app/agents/importance_agent.py)): Classifies every email into `Critical`, `High`, `Medium`, `Low`, or `Suspicious` with confidence scores and reasoning. Inspects Spam folder emails to rescue misclassified legitimate opportunities (interviews, university notices, conferences) while never trusting urgent wording blindly.
4. **Event Extraction Agent** ([`event_agent.py`](backend/app/agents/event_agent.py)): Extracts meetings, conferences, exams, interviews, and deadlines anchored to the email's timestamp and configured timezone (`Asia/Karachi`). Marks ambiguous dates/times with `is_uncertain=True` rather than fabricating data.
5. **Validation & Decision Agent** ([`validation_agent.py`](backend/app/agents/validation_agent.py)): Verifies extracted date/time formats, fingerprints events to detect duplicates, updates, or cancellations, persists `EmailAnalysis` and `ExtractedEvent` records, and applies user notification rules.
6. **WhatsApp Notification Agent** ([`notification_agent.py`](backend/app/agents/notification_agent.py)): Formats credential-redacted professional alerts, calls the Official Meta WhatsApp Cloud API (`graph.facebook.com`), stores delivery status and `wamid` IDs, prevents duplicates via `idempotency_key`, and synchronizes 1-day-before & 1-hour-before reminders.

---

## Project Structure

```text
MailGuard-AI/
├── backend/
│   ├── alembic/                # SQLAlchemy / Alembic database migrations
│   ├── app/
│   │   ├── agents/             # 6 specialized LangGraph agents
│   │   ├── api/                # FastAPI REST routers (auth, emails, events, notifications, agents, reminders, settings, dashboard, system)
│   │   ├── core/               # Config, Fernet token encryption, secret-masking logger, sanitization
│   │   ├── database/           # SQLAlchemy session (SQLite WAL / PostgreSQL-ready) & seeding
│   │   ├── models/             # All 10 SQLAlchemy ORM tables
│   │   ├── scheduler/          # APScheduler periodic Gmail polling, reminders, daily digest
│   │   ├── schemas/            # Pydantic API & Gemini structured-output schemas
│   │   ├── services/           # Gmail OAuth/API, Gemini API, Meta WhatsApp Cloud API, Reminders, opt-in Demo Mode
│   │   ├── workflows/          # Compiled LangGraph StateGraph
│   │   └── main.py             # FastAPI application entrypoint
│   ├── tests/                  # Pytest integration suite
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/         # Sidebar, CalendarWidget, EmailDetailModal, StatusBadge, ui primitives
│   │   ├── layouts/            # DashboardLayout with live monitoring toggle & scan progress bar
│   │   ├── pages/              # All 10 SaaS dashboard pages
│   │   ├── services/           # Typed Axios API client
│   │   ├── hooks/              # Dark-first ThemeProvider (dark + optional light mode)
│   │   └── types/              # TypeScript interfaces
│   └── package.json
├── .env.example
├── .gitignore
├── docker-compose.yml
├── start-dev.ps1
└── README.md
```

---

## Quick Start (Local Development)

### Prerequisites
- Python **3.11+** (tested on Python 3.14)
- Node.js **20+** and npm

### 1. Configure Environment Variables
Copy `.env.example` to `.env` in the project root:
```powershell
Copy-Item .env.example .env
```
Edit `.env` and fill in your credentials (see detailed setup guides below).

### 2. Backend Setup
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```
API interactive docs: `http://localhost:8000/docs`

### 3. Frontend Setup
In a second terminal:
```powershell
cd frontend
npm install
npm run dev
```
Open the dashboard at: `http://localhost:5173`

> **Windows Shortcut:** You can also run `.\start-dev.ps1` from the project root after setup to start both backend and frontend together.

---

## Step-by-Step Integration Setup Guides

### A. Google OAuth 2.0 & Gmail API (Read-Only)
1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a new project (e.g., `MailGuard AI`).
2. Go to **APIs & Services -> Library**, search for **Gmail API**, and click **Enable**.
3. Go to **APIs & Services -> OAuth consent screen**:
   - Choose **External** (Testing mode is free and requires no Google verification for up to 100 test users).
   - Add scope: `https://www.googleapis.com/auth/gmail.readonly`.
   - Under **Test users**, add your own Gmail address.
4. Go to **APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**:
   - Application type: **Web application**.
   - Authorized redirect URI: `http://localhost:8000/api/auth/google/callback`
5. Copy the **Client ID** and **Client Secret** into `.env`:
   ```env
   GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=your-client-secret
   GOOGLE_REDIRECT_URI=http://localhost:8000/api/auth/google/callback
   ```
6. Restart the backend, open **Settings** in MailGuard AI, and click **Connect Gmail (Read-Only)**.

### B. Google Gemini API Setup
1. Visit [Google AI Studio](https://aistudio.google.com/apikey) and create a Gemini API key.
2. Add it to `.env`:
   ```env
   GEMINI_API_KEY=your-gemini-api-key
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
3. **Important Budget Note:** Gemini API usage and quotas are **completely separate** from consumer Google AI Pro subscriptions. Free-tier rate limits and model availability can change over time; MailGuard AI automatically retries transient 429 rate-limit responses and caches analysis results in SQLite to avoid redundant model calls.

### C. Official Meta WhatsApp Cloud API Setup
1. Open [Meta for Developers](https://developers.facebook.com/) and create a new App (**Business** type).
2. Add the **WhatsApp** product to your app and open **WhatsApp -> API Setup**.
3. Copy the following values into `.env`:
   - **Temporary/System User Access Token** -> `WHATSAPP_ACCESS_TOKEN`
   - **Phone number ID** (Meta's provided test number) -> `WHATSAPP_PHONE_NUMBER_ID`
   - **WhatsApp Business Account ID** -> `WHATSAPP_BUSINESS_ACCOUNT_ID`
   - **Recipient phone number** (digits with country code, e.g., `923001234567`) -> `WHATSAPP_RECIPIENT_NUMBER`
   - Verify your recipient phone number under **To -> Manage phone number list** in Meta's API Setup console (required for test numbers).
4. **24-Hour Messaging Rule:** Meta allows free-form text messages to a verified test recipient after they send a message to the test number (opening a 24h customer-care window), or via an approved template (e.g., `hello_world` via `WHATSAPP_TEMPLATE_NAME`).
5. Restart the backend, open **WhatsApp Alerts**, and click **Send Test Message** to verify real delivery and inspect the returned `wamid`.
6. **Important Billing Note:** Meta's test number has recipient and message limits. Production WhatsApp Business numbers require business verification and may incur conversation charges depending on Meta's current pricing.

---

## Testing Instructions

Run the automated backend integration test suite:
```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```
Tests verify:
- Fernet OAuth token encryption/decryption & credential redaction
- Health, Settings, and Scheduler endpoints
- WhatsApp API honesty (never fakes delivery when credentials are missing)
- Full 6-agent LangGraph workflow execution & duplicate prevention via `ProcessedEmails`
- Spam Intelligence (rescuing legitimate emails from Spam + blocking phishing/prompt injection)
- Automatic reminder updates and cancellations when events are rescheduled or cancelled

Build-check the frontend:
```powershell
cd frontend
npm run build
```

---

## University Project Demonstration Guide

1. **Start Backend & Frontend** and open `http://localhost:5173`.
2. **Overview Dashboard**: Show live KPI cards, 7-day Email Activity chart, Importance Distribution chart, Interactive Calendar, Active Automations, and integration health badges.
3. **Live Gmail or Opt-In Demo Mode**:
   - *With real credentials*: Click **Connect Gmail (Read-Only)** in **Settings**, authorize access, click **Scan Gmail**, and watch live scanning progress.
   - *For offline/classroom demos*: Click **Run Demo Pipeline** in **Settings** (or Overview). Every demo record is explicitly labeled `Demo` and runs through the real 6-agent LangGraph StateGraph.
4. **Spam Intelligence Page**: Highlight the legitimate technical interview email **rescued from Spam** alongside the blocked **prompt-injection phishing email**, pointing out the read-only Gmail security guarantee.
5. **AI Agent Activity Page**: Show the 6-agent pipeline cards, execution latencies, input/output traces, and conditional routing decisions proving true multi-agent orchestration.
6. **Upcoming Events & Deadlines**: Confirm or cancel an event and show reminders updating automatically on the **Reminders** page.
7. **WhatsApp Alerts**: Send a real test notification via Official Meta Cloud API (or inspect real error diagnostics if credentials are absent) and show the **Daily Intelligence Digest** preview.

---

## Known Limitations & Future Improvements

- **Gmail Push Notifications (Pub/Sub):** Currently uses APScheduler polling (`2–5 min` configurable). `GmailConnection.last_history_id` and `handle_pubsub_history_checkpoint()` are already implemented so Google Cloud Pub/Sub webhooks can be added without refactoring the LangGraph agents.
- **PostgreSQL Scaling:** SQLite (`WAL` mode) is used locally for zero-config setup. Switching to PostgreSQL only requires updating `DATABASE_URL` in `.env` and running `alembic upgrade head`.
- **Multi-User Authentication:** Currently scoped to a single local workspace user; JWT/OAuth user session auth can be layered onto `app/api/deps.py` for multi-tenant cloud deployment.
- **Meta Temporary Token Expiry:** Meta's developer test token expires every 24 hours; for long-running deployments, generate a permanent System User token in Meta Business Manager.
