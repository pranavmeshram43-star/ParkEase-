# ParkEase – Smart Parking Management and Booking System

ParkEase is a full-stack smart parking discovery, reservation, and facility management web application built with React, TypeScript, Tailwind CSS, OpenStreetMap + Leaflet, Node.js/Express REST APIs, and persistent SQLite storage.

## Key Capabilities

### 1. Customer Workflow
- **Registration & Sign In**: Register as a Customer with Indian mobile (`+91`) and vehicle registration (`MH31...`) details.
- **Interactive Map & Location Search**: Browse smart parking facilities across Nagpur, Maharashtra (`Wadi`, `Sitabuldi`, `Dharampeth`, `MIHAN / Airport`, `Sadar`, `Civil Lines`) on an OpenStreetMap + Leaflet map, search Indian streets/localities via `/api/geocode`, and filter by bay type (`EV`, `Covered`, `Accessible`, `Compact`) and arrival/departure time windows.
- **Live Slot Selection & Double-Booking Prevention**: Inspect floor-by-floor parking bays in real time. Reservations execute inside an atomic SQLite `BEGIN IMMEDIATE` transaction that checks overlapping time windows (`start_time < newEnd AND end_time > newStart`) to prevent concurrent double booking.
- **Demo Payment System**: Supports `UPI (GPay / PhonePe)`, `RuPay / Cards`, and `Paytm / Wallet` in INR (`₹`) with explicit `Success`, `Failed`, and `Pending` states, bank settlement verification for pending transactions, and automatic retry for declined attempts.
- **Booking History & Cancellation**: View booking status, transaction IDs, complete unpaid bookings, and cancel eligible reservations with automatic refund status updates.

### 2. Parking Owner Workflow
- **Owner Dashboard**: Track owned facilities, live occupancy percentage, incoming reservations, and 7-day settled earnings charts.
- **Facility & Map Pin Management**: Add new parking facilities with interactive OpenStreetMap click-to-pin coordinates or address lookup, configure hourly rates, toggle active status, and delete unused locations.
- **Slot CRUD Operations**: Add bays (`standard`, `ev`, `covered`, `compact`, `accessible`), toggle availability (`available`, `maintenance`, `disabled`), and delete unused slots.

### 3. Administrator Workflow
- **First-Run Admin Claim or Environment Passcode**: Configure `ADMIN_PASSCODE` in `.env`, or claim the primary administrator account once via the in-app **Admin Portal** setup form.
- **Governance & Audit**: Manage customers and parking owners (role switching, suspend/activate), approve or suspend parking locations, update booking lifecycle states, view platform revenue and fee breakdowns, and inspect the chronological system activity log.

## Setup & Running Locally

### Prerequisites
- Node.js `v22+` (includes built-in `node:sqlite`)
- npm

### Installation & Development
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (optional—if `ADMIN_PASSCODE` is omitted, use the inline First-Run Admin Claim form in the Admin Portal):
   ```bash
   cp .env.example .env
   ```
3. Start the full-stack development server (Express REST API + Vite middleware on port `3000`):
   ```bash
   npm run dev
   ```
4. Build and run in production:
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

## REST API Overview
- `GET /api/health` — Service health check
- `POST /api/auth/register` / `POST /api/auth/login` — Customer & Owner authentication (`scrypt` + HMAC-SHA256 Bearer tokens)
- `GET /api/auth/admin-status` / `POST /api/auth/admin-claim` / `POST /api/auth/admin-login` — Administrator authentication
- `GET /api/locations` & `GET /api/locations/:id` — Real-time location & slot availability queries
- `GET /api/geocode?q=...` — OpenStreetMap Nominatim location lookup proxy
- `POST /api/bookings/quote` / `POST /api/bookings` / `POST /api/bookings/:id/cancel` — Pricing & atomic reservation management
- `POST /api/payments/process` & `POST /api/payments/:bookingId/verify` — Demo payment gateway (`success`, `failed`, `pending`)
- `GET /api/owner/dashboard`, `/api/owner/locations/*`, `/api/owner/slots/*` — Owner CRUD routes
- `GET /api/admin/overview`, `/api/admin/users`, `/api/admin/locations`, `/api/admin/bookings`, `/api/admin/activity` — Admin governance routes

## Architecture Notes
- Persistent SQLite database is stored in `data/parkease.db` using parameterized prepared statements.
- Authentication tokens are held strictly in React client memory (`Authorization: Bearer <token>`) without storing credentials in `localStorage` or `sessionStorage`.
- Note on Firebase: Because the AI Studio Firebase provisioning step was declined during setup, persistent storage and authentication are implemented via the Node.js + Express + SQLite backend (`data/parkease.db`) so every feature operates end-to-end without requiring external cloud billing.
