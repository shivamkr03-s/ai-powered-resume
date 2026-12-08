# PlaceIQ — AI Resume Analyser & Campus Placement Platform

PlaceIQ connects job-seeking students, campus recruiters, and university placement officers in a single full-stack workspace powered by PostgreSQL, Drizzle ORM, Firebase Authentication, and server-side Gemini AI diagnostics.

## Features

- **AI Resume Analyser**: Drag-and-drop PDF/DOCX uploads (max 5 MB), target-role calibration (`Software Engineer`, `Data Analyst`, `Core/ECE`, `Marketing`), 6-category scoring (ATS, Content, Formatting, Keywords, Impact, Grammar), Recharts radar & score progression charts, before/after bullet rewrites, JD matching, and permanent resume deletion.
- **Candidate Dashboard**: Editable profile builder, skill-gap roadmap, AI-ranked job matches with eligibility checks and match explanations, 5-stage Kanban application tracker, AI mock interview evaluator, and tailored cover letter generator.
- **Recruiter Dashboard**: Job posting & management, multi-criteria candidate search, AI-ranked applicant pipeline with interview scheduling, and bulk resume screening against a JD.
- **Placement Cell Panel**: Placement drives with automatic eligibility filtering, job approvals, Recharts department & skills analytics, and one-click CSV report exports.

## Architecture & Project Structure

```
├── server.ts                       # Express API + Vite dev/prod server (port 3000)
├── src/
│   ├── db/
│   │   ├── schema.ts               # Drizzle PostgreSQL schema (11 relational tables)
│   │   ├── index.ts                # pg Pool connection (object method)
│   │   ├── drizzle.config.ts       # Drizzle Kit admin migration config
│   │   ├── users.ts                # Idempotent user upsert & lookup helpers
│   │   └── seed.ts                 # Demo seed script (3 candidates, 2 recruiters, 5 jobs)
│   ├── lib/
│   │   ├── firebase.ts             # Client Firebase Auth (Google Sign-In)
│   │   ├── firebase-admin.ts       # Server Firebase Admin ID token verification
│   │   ├── fileParser.ts           # PDF (pdf-parse) & DOCX (mammoth) text extraction
│   │   └── gemini-ai.ts            # Server-side @google/genai + Zod + deterministic fallback
│   ├── middleware/auth.ts          # requireAuth & requireRole RBAC middleware
│   ├── utils/
│   │   ├── resumeAnalytics.ts      # Pure scoring, keyword matching, eligibility, CSV helpers
│   │   └── resumeAnalytics.test.ts # Unit tests (node:test)
│   ├── context/AppContext.tsx      # Auth state, dual theme, seeded + live state
│   └── components/                 # Modular UI views & Recharts visualizations
└── .env.example                    # Required environment variables template
```

## Setup & Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables in `.env` (refer to `.env.example`):
   - `GEMINI_API_KEY`
   - `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`
3. Push database schema and run seed:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   npx tsx src/db/seed.ts
   ```
4. Start the development server on port 3000:
   ```bash
   npm run dev
   ```
5. Run unit tests & type checks:
   ```bash
   npx --yes tsx --test src/utils/resumeAnalytics.test.ts
   npm run lint
   npm run build
   ```
