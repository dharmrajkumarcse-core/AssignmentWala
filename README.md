# AssignmentWala (AW) — MVP

AssignmentWala is an **AI + Human academic guidance** MVP for school and college students, built with a black-and-gold theme, clean HTML/CSS/JavaScript frontend, and a zero-dependency Node.js backend ready to transition to the Supabase Free Tier.

> **Educational Integrity Commitment:** AssignmentWala helps students decode prompts, review core concepts, and organize study outlines. It does **not** promote plagiarism, ghostwriting, or grade guarantees.

---

## What Is Implemented & Tested Today

- **Homepage (`index.html`, `style.css`, `script.js`):** Responsive black-and-gold design, mobile navigation drawer, accessible focus states, transparent workflow explanation, academic integrity standards, and honest FAQ (zero fake testimonials or fabricated metrics).
- **Student Auth (`auth.html`, `portal.js`):** Student sign-up and login backed by `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, and `GET /api/auth/me` with `scrypt` password hashing and `HttpOnly` HMAC-SHA256 signed session cookies.
- **Student Dashboard (`dashboard.html`, `portal.js`):** Submit requests (title, subject, education level, future deadline, instructions, optional attachment up to 5 MB), view an immediate rule-based **Educational Study Outline**, track status (`Submitted`, `In Review`, `Needs Clarification`, `Guidance Ready`, `Completed`), and read human mentor notes.
- **Secure File Uploads (`src/multipart.js`, `src/validation.js`):** Server-side extension, MIME type, 5 MB size cap, and magic-byte verification for `.pdf`, `.docx`, `.txt`, `.png`, and `.jpg/.jpeg`. Files are stored outside the static webroot in `uploads/` under randomized UUID names and served only to the owning student or an admin with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
- **B.Tech Subjects & Coding Lab (`practice.html`, `practice.js`, `practice-worker.js`, `src/practiceProblems.js`):** Expanded B.Tech engineering subject tracks (DSA, C/C++/Java/Python, DBMS & SQL, OS, CN, Discrete Math, Digital Logic, AI/ML) plus a CodeTantra/HackerRank-style interactive Coding Lab with sample & hidden test cases executed inside an isolated browser Web Worker (2s timeout, no DOM/network access), saved student attempts, and one-click Mentor Code Review handoff.
- **Community Messages (`chat.html`, `chat.js`):** Publicly readable and open-for-all study chat with verified student/mentor badges for signed-in users, guest display names for visitors, admin moderation (`DELETE /api/chat/:id`), and a **server-enforced 30-second cooldown per send** (`429 Too Many Requests` + `Retry-After` + live UI countdown).
- **Security Hardening (`src/rateLimit.js`, `server.js`):** Content Security Policy (`script-src 'self'`), `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy`, same-origin check on mutating requests, auth brute-force rate limiting, explicit `scrypt` parameters, and control-character sanitization.
- **Admin / Mentor Dashboard (`admin.html`, `admin.js`):** Admin-only review queue with status filter, search, authorized file download, status updates, and educational guidance note publishing.

## What Is Not Implemented Yet (Honest MVP Scope)

- **Online payments** (not wired yet).
- **Automated email notifications** (status updates appear inside the student dashboard).
- **Live external AI / LLM API calls** (the Study Outline Starter is deterministic and clearly labeled as a structured planning guide).
- **Live cloud Supabase connection** (`supabase/schema.sql` is provided for production migration; the local server stores data in `./data/db.json` and `./uploads/` so it works offline with zero cost).

---

## Project Structure

```text
.
├── index.html          # Public landing page
├── auth.html           # Student login & sign-up page
├── dashboard.html      # Student dashboard & request submission form
├── admin.html          # Admin/mentor review queue
├── chat.html           # Open-for-all study chat (30s cooldown)
├── style.css           # Black-and-gold responsive design system
├── script.js           # Shared mobile navigation & fetch helpers
├── portal.js           # Student auth & dashboard client logic
├── admin.js            # Admin review dashboard client logic
├── chat.js             # Open study chat & cooldown countdown logic
├── api/index.js        # Vercel serverless entrypoint
├── vercel.json         # Vercel routing & CSP security headers
├── src/
│   ├── localServer.js  # Local Node.js HTTP server (`npm start`)
│   ├── router.js       # Shared HTTP route & security handler
│   ├── env.js          # .env loader and runtime config
│   ├── auth.js         # scrypt hashing & HMAC-signed HttpOnly cookies
│   ├── rateLimit.js    # Sliding-window rate limiter & 30s chat cooldown
│   ├── validation.js   # Server-side input & file magic-byte validation
│   ├── multipart.js    # Bounded multipart/form-data & JSON parsers
│   └── store.js        # Atomic local JSON store & study outline builder
├── supabase/
│   └── schema.sql      # Supabase Postgres tables, RLS & private Storage rules
├── tests/
│   └── api.test.js     # Automated API, auth, RBAC & upload security tests
├── scripts/
│   └── check.mjs       # Syntax check across all JS files
├── .env.example        # Environment variable template (no real secrets)
└── package.json
```

---

## Quick Start (Local Development — ₹0)

Requires **Node.js 20+** (no `npm install` needed).

1. **Create your `.env` file** by copying `.env.example`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. **Edit `.env`** and fill in:
   - `SESSION_SECRET`: generate a random hex string with:
     ```powershell
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD`: set a strong local password for the mentor/admin account so you can sign in at `/admin.html`.
3. **Start the server:**
   ```powershell
   npm start
   ```
4. **Open in your browser:**
   - Homepage: `http://127.0.0.1:3000/`
   - Student Login/Sign Up: `http://127.0.0.1:3000/auth.html`
   - Student Dashboard: `http://127.0.0.1:3000/dashboard.html`
   - Admin Review Queue: `http://127.0.0.1:3000/admin.html`

5. **Run verification checks & automated tests:**
   ```powershell
   npm run check
   npm test
   ```

---

## Low-Cost Backend Recommendation (₹0–₹2,000 Starting Budget)

For moving this MVP online within a **₹0–₹2,000** budget, **Supabase Free Tier (\$0/month)** + static/Node hosting on a free tier (such as Render/Railway/Vercel for frontend + lightweight API) is suitable as long as you plan around these verified Free Plan limits:

| Resource | Supabase Free Plan Limit | Impact on AssignmentWala MVP |
| --- | --- | --- |
| Database size | **500 MB** | Plenty for thousands of text requests and profiles |
| Auth users | **50,000 MAUs** | More than enough for early campus/school launch |
| File storage | **1 GB** | Safe with our **5 MB/file cap** (~200+ uploads); archive old files periodically |
| Network egress | **5 GB** (+ 5 GB cached) | Sufficient for PDF/image downloads during MVP |
| Active projects | **2 projects max** | Use 1 project for production |
| Auth emails | **2 emails/hour** (built-in) | **Important:** hook up a free custom SMTP (e.g., Brevo/Resend free tier) before public student signups |
| Inactivity pause | **Pauses after 7 days idle** | Unpause in Supabase dashboard if traffic is idle for a week |
| Backups | **None on Free tier** | Export table backups periodically |
| Paid upgrade | **Pro starts at \$25/month** | Exceeds the ₹2,000 budget, so stay on Free tier until revenue covers it |

### Deploying to Vercel + Supabase Free Tier (₹0)

Vercel Serverless Functions have a read-only filesystem (`EROFS` if writing to `./data` or `./uploads`) and a 4.5 MB request body limit. This repo includes [`vercel.json`](./vercel.json), [`api/index.js`](./api/index.js), and [`src/supabaseStore.js`](./src/supabaseStore.js) so it deploys cleanly on Vercel when connected to Supabase:

1. **Create a free Supabase project** at [supabase.com](https://supabase.com) and run [`supabase/schema.sql`](./supabase/schema.sql) in **SQL Editor** (creates `aw_users`, `aw_requests`, `aw_chat_messages`, `aw_practice_attempts`, and the private `assignment-attachments` bucket).
2. **Import the GitHub repo in Vercel** (Framework Preset: **Other**; leave Build Command and Output Directory empty).
3. **Add Environment Variables in Vercel** (Project Settings -> Environment Variables):
   - `SUPABASE_URL`: your Supabase Project URL (`https://<project>.supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY`: your Supabase `service_role` secret key (**server-only**, never in frontend JS)
   - `SESSION_SECRET`: random 64-char hex string (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `ADMIN_EMAIL` & `ADMIN_PASSWORD`: credentials for `/admin.html`
   - `MAX_UPLOAD_MB=4` (keeps uploads safely under Vercel's 4.5 MB body limit)
4. **Redeploy** in Vercel. Check `https://your-app.vercel.app/api/health` — it should report `"status": "ok"` and `"storageBackend": "supabase"`.

