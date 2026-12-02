# Lumina Eye Care — Clinic Appointment Booking

A full-stack, mobile-friendly appointment booking and staff operations portal built for a small eye clinic using **Node.js (v22+)**, **Express**, and **SQLite (`node:sqlite`)**.

## Key Features

### Patient Booking Portal (`/`)
- **Specialist Selection**: Choose from seeded board-certified ophthalmologists with specialties and bios.
- **Real-Time Slot Picker**: Morning (`09:00 – 12:30`) and Afternoon (`14:00 – 16:30`) 30-minute consultation slots with live availability counts.
- **Database-Enforced Double-Booking Prevention**: A partial unique index (`idx_unique_active_slot`) guarantees no two active (`status != 'cancelled'`) bookings can claim the same doctor, date, and slot—even under concurrent requests (`409 Conflict`). Cancelled slots automatically reopen.
- **Instant Confirmation & Calendar Export**: Displays a booking reference ticket with one-click `.ics` calendar download.

### Staff Portal (`/staff`)
- **Authenticated Access**: Protected by PBKDF2-SHA256 salted password hashing and HMAC-SHA256 signed `HttpOnly` session cookies.
- **Daily Schedule Filters**: Filter appointments by date (`Today`, `Tomorrow`, `All Dates`, or custom date picker), specialist, status (`booked`, `attended`, `cancelled`), or patient name/phone search.
- **Visit Status Management**: One-click actions to mark appointments as **Attended** or **Cancelled** with live KPI summary counts.
- **Responsive Mobile Layout**: Adapts cleanly from desktop tables to stacked mobile cards below `720px` with 44px+ touch targets.

---

## Project Structure

```text
clinic-booking/
├── public/
│   ├── index.html          # Patient appointment booking UI
│   ├── staff.html          # Staff login & daily schedule portal
│   ├── styles.css          # Responsive clinical design system
│   ├── app.js              # Patient booking logic & .ics generator
│   └── staff.js            # Staff dashboard & filtering logic
├── src/
│   ├── app.js              # Express app configuration
│   ├── auth.js             # PBKDF2-SHA256 & HMAC-SHA256 session auth
│   ├── db.js               # SQLite schema, partial unique index & seed data
│   ├── server.js           # HTTP server entrypoint
│   ├── middleware/
│   │   └── security.js     # Security headers, rate limiting & input validators
│   └── routes/
│       ├── public.js       # Public booking & slot APIs
│       └── staff.js        # Protected staff auth & management APIs
├── tests/
│   └── api.test.js         # Automated E2E integration tests
├── package.json
└── README.md
```

---

## Setup & Running Locally

### Prerequisites
- **Node.js 22.0+** (uses built-in `node:sqlite` — no native compilation or external database server required)

### Installation & Start

```bash
git clone https://github.com/Ohhks/clinic-appointment-booking.git
cd clinic-appointment-booking
npm install
npm start
```

Open in your browser:
- **Patient Booking**: `http://localhost:3000/`
- **Staff Portal**: `http://localhost:3000/staff`

### Demo Staff Credentials
- **Email**: `staff@luminaeye.com`
- **Password**: `Clinic@2026`

### Environment Variables (Optional)

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP server port |
| `DB_PATH` | `./data/clinic.db` | SQLite database file path |
| `SESSION_SECRET` | Random 32-byte key | Secret used to sign staff session cookies |
| `STAFF_DEFAULT_PASSWORD` | `Clinic@2026` | Initial seeded staff password |

---

## Running Tests

```bash
npm test
```

Runs `tests/api.test.js` using Node's built-in test runner (`node --test`), verifying:
- Input validation (past dates, invalid slots, invalid phone numbers)
- Booking creation & real-time slot locking
- `409 Conflict` double-booking prevention & automatic slot reopening after cancellation
- Staff authentication (`401` guard), date/search filtering, and status updates (`attended` / `cancelled`)
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `CSP`)

---

## API Reference

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Health check |
| `GET` | `/api/doctors` | Public | List clinic specialists |
| `GET` | `/api/slots?doctorId=&date=YYYY-MM-DD` | Public | Slot availability for doctor & date |
| `POST` | `/api/appointments` | Public | Create booking (`409` on duplicate slot) |
| `POST` | `/api/staff/login` | Public | Sign in and set `HttpOnly` session cookie |
| `POST` | `/api/staff/logout` | Public | Clear session cookie |
| `GET` | `/api/staff/me` | Staff | Current signed-in staff info |
| `GET` | `/api/staff/appointments` | Staff | Filterable by `date`, `doctorId`, `status`, `q` |
| `PATCH` | `/api/staff/appointments/:id` | Staff | Update status (`booked`, `attended`, `cancelled`) |
