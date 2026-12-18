# SmartDesk AI

**SmartDesk AI** is an enterprise internal support and knowledge management platform built with React, TypeScript, Tailwind CSS, Express, Cloud Firestore, and the server-side Gemini Interactions API (`@google/genai`).

It provides department-scoped ticket routing across **IT**, **HR**, and **Administration**, a governed Knowledge Base publishing workflow, role-based access control, and a Knowledge Base-grounded AI Assistant.

## Key Features

- **Role-Based Access & Governance**
  - **End Employee**: Submit support requests, attach files, track personal tickets, browse published Knowledge Base guides, and ask the AI Assistant.
  - **Support Team Member**: Work on department-assigned tickets, collaborate via public replies or internal notes, and summarize tickets with AI.
  - **Support Admin**: Manage department queues (`IT`, `HR`, or `Administration`), assign tickets to active team members within their department, and manage Knowledge Base articles and categories.
  - **Administrator**: Full cross-department visibility, employee provisioning/editing/deletion, category administration, and audit history access.
- **Department-Scoped Ticket Routing**
  - Tickets created for a specific department (`IT`, `HR`, or `Administration`) automatically route and restrict assignment strictly to active `Support Admin` and `Support Team Member` accounts in that matching department.
- **Knowledge Base & Publishing Workflow**
  - Structured troubleshooting articles with procedure steps, keywords, and `Draft` / `Published` / `Archived` lifecycle states.
- **KB-Grounded AI Assistant & Triage (`/api/ai/*`)**
  - Grounded Q&A strictly from published Knowledge Base guides with direct article citations and one-click ticket prefill when a guide is missing.
  - Live category & KB deflection suggestions during ticket creation, ticket thread summarization, and agent reply drafting.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend**: Node.js, Express (`server.ts`), `@google/genai` SDK
- **Database & Rules**: Firebase Cloud Firestore (`firebase-blueprint.json`, `firestore.rules`)

## Prerequisites

- Node.js 20+
- A Gemini API key (`GEMINI_API_KEY`)
- A Firebase project with Cloud Firestore enabled

## Getting Started

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env` and fill in your values:

   ```bash
   cp .env.example .env
   ```

   | Variable | Required | Description |
   | --- | --- | --- |
   | `GEMINI_API_KEY` | Yes | Server-side Gemini API key used by `/api/ai/*` routes. Never exposed to the browser. |
   | `APP_URL` | Optional | Public URL where the app is hosted. |
   | `SESSION_SECRET` | Optional | Secret for signing `/api/auth/verify` bearer session tokens (auto-generated in dev if omitted). |

3. **Configure Firebase**

   Update `firebase-applet-config.json` with your Firebase web app config and deploy `firestore.rules` to your project:

   ```bash
   firebase deploy --only firestore:rules
   ```

4. **Run in development**

   Starts the Express server with Vite middleware on port `3000`:

   ```bash
   npm run dev
   ```

5. **Type-check, lint rules, and build for production**

   ```bash
   npm run lint
   npm run lint:rules
   npm run build
   npm start
   ```

## Project Structure

```text
├── server.ts                      # Express API server (auth hashing/sessions + /api/ai/* Gemini routes)
├── firestore.rules                # Cloud Firestore security rules
├── firebase-blueprint.json        # Firestore collection & schema blueprint
├── firebase-applet-config.json    # Firebase client configuration
├── index.html                     # SPA entry HTML
├── src/
│   ├── App.tsx                    # Root shell, role workspace, and view routing
│   ├── models/types.ts            # Domain models and role normalization
│   ├── firebase/firebase.ts       # Firestore SDK initialization
│   ├── services/                  # Auth, Firestore data service, and client AI helpers
│   └── components/                # UI views, modals, drawers, and AI Assistant popup
└── .env.example                   # Environment variable template
```

## License

MIT
