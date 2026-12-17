# SETU 112 — From Crash to Critical Care. Without Delay.

An end-to-end post-road-crash emergency orchestration platform built to save lives within the **Platinum Hour (0–10 min)** and **Golden Hour (0–60 min)** window.

## Continuous 9-Stage Emergency Lifecycle
`CRASH REPORTED` → `TRIAGE` → `DISPATCH` → `AMBULANCE EN ROUTE` → `HOSPITAL MATCHING` → `ER PRE-ALERT` → `PATIENT ARRIVAL` → `ADMISSION` → `CASE CLOSURE`

## Application Routes
- `/` — Landing page & role selection
- `/sos` — Citizen / Good Samaritan emergency interface
- `/ambulance` — Ambulance / EMT operations console
- `/hospital` — Hospital emergency department portal
- `/control` — Central emergency response command & control room
- `/incident/:id` — Detailed incident dossier & audit trail
- `/demo` — Guided end-to-end demonstration & 4-role split matrix
- `/analytics` — Emergency response SLA & capacity analytics

## Technology Stack
- **Frontend:** React 19 + Vite, Tailwind CSS v4, React Router v7, Lucide React, Recharts, Leaflet + React-Leaflet + OpenStreetMap + OSRM Routing API (with graceful fallback), React Hook Form, `qrcode` + `jsqr`.
- **Offline:** Service Worker (`frontend/public/sw.js`), IndexedDB (`prana_offline_db`), `localStorage` for UI prefs, compact SMS payloads (`GH1|...`), QR Trauma Passport.
- **Backend:**
  - **Cloud Production:** Supabase PostgreSQL + Auth + RLS + Realtime + Storage + Edge Functions (`supabase/migrations/001_initial_schema.sql`, `supabase/functions/orchestrate-incident/index.ts`).
  - **Public Demo Mode:** Local Node.js + Express + `node:sqlite` + SSE orchestrator (`backend/`), requiring no login or credentials to run.
