# WorkLog Prime — Freelancer Time Tracking & Invoicing App

> **Every Hour Logged. Every Hour Billed.**

WorkLog Prime is a full-stack, mobile-responsive freelancer time tracking, weekly calendar scheduling, AI-assisted work description, and offline PDF invoicing application built with **React 19**, **TypeScript**, **Tailwind CSS**, **Vite**, and **Express**.

---

## Key Features

- **Live Work Timer & Money Tracking**: Start/Pause/Stop timer with real-time earnings calculation (`Today: 8h 45m = $288.75`).
- **Interactive Weekly Calendar**: Google Calendar-style weekly grid supporting click-and-drag (mouse & touch) to log hours directly into time slots.
- **AI Description Rewriter**: Turns rough notes (e.g., `"payment API"`) into client-ready invoice sentences via server-side Gemini AI.
- **1-Click Invoicing & Offline PDFs**: Generates branded Deep Navy & Emerald PDF invoices completely offline (`jsPDF` — no internet required).
- **Public Client Approval Links**: Share a public URL (`/?approve=<token>`) so clients can review hours and click **Approve** without creating an account.
- **Timesheet Exports (100% Offline)**: Export filtered logs to **PDF**, **CSV**, and **Excel (`.xlsx`)** with zero external network calls.
- **Multi-Client Billing**: Manage unlimited clients with custom hourly rates, currencies (`USD`, `EUR`, `GBP`, `CAD`, `AUD`), and color tags.
- **User-Friendly Authentication**:
  - One-click **Demo Login** (`demo@worklogprime.com` / `demo1234`)
  - Simple **Email + Password** signup
  - **Continue with Google** (optional OAuth Client ID)
  - **Remember Me** persistent HTTP-only cookie sessions
  - Real **Forgot Password?** email delivery via SMTP (`nodemailer`)
- **Dark Mode & Light Mode**: Instant theme toggle in the top bar.

---

## How to Install

### Prerequisites
- **Node.js 20+** (recommended: Node 22 LTS)
- **npm** (comes with Node.js)

### Installation Steps

```bash
# 1. Unzip or clone the project folder
cd worklog-prime

# 2. Install dependencies
npm install

# 3. Create your environment file from the template
cp .env.example .env

# 4. Start the development server (runs Express API + Vite on port 3000)
npm run dev
```

Open **`http://localhost:3000`** in your browser.

### Production Build & Start

```bash
npm run build
npm start
```

---

## How to Set API Keys & Environment Variables

Open `.env` in the root folder and configure the variables below (never commit `.env` or put real keys inside source code):

1. **Gemini AI Key (for AI Description Rewrite)**:
   - Get an API key from [Google AI Studio](https://aistudio.google.com/apikey).
   - Add it to `.env`:
     ```env
     GEMINI_API_KEY="your_gemini_api_key_here"
     ```
   - Calls run strictly on the server (`/api/ai/rewrite-description`) so your key is never exposed to the browser.

2. **Session Secret**:
   ```env
   SESSION_SECRET="replace-with-a-long-random-secret-string"
   ```

3. **SMTP Email Settings (for Forgot Password Reset Emails)**:
   ```env
   SMTP_HOST="smtp.yourprovider.com"
   SMTP_PORT="587"
   SMTP_USER="your-smtp-username"
   SMTP_PASS="your-smtp-password"
   SMTP_FROM="WorkLog Prime <no-reply@yourdomain.com>"
   ```
   *(If SMTP variables are left empty in development, WorkLog Prime automatically creates an Ethereal test email account and shows a preview link to inspect the sent email.)*

4. **Google Sign-In (Optional)**:
   - Create an **OAuth 2.0 Web Client ID** in [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
   - Under **Authorized JavaScript origins**, add `http://localhost:3000` and your deployed URL (e.g., `https://worklog-prime.vercel.app`).
   - Set in `.env` (or Vercel **Project Settings → Environment Variables**):
     ```env
     GOOGLE_CLIENT_ID="your-google-client-id.apps.googleusercontent.com"
     ```

### Deploying to Vercel

WorkLog Prime includes `vercel.json` and `api/index.ts` so all `/api/*` routes run automatically as a Vercel Serverless Function alongside the Vite frontend:

1. Push the full project (including `vercel.json` and `api/index.ts`) to your GitHub repository.
2. Add any desired environment variables (`SESSION_SECRET`, `GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, SMTP variables) in Vercel **Project Settings → Environment Variables**.
3. Redeploy on Vercel.

---

## How to Change the Logo

All branding is centralized in **`src/components/BrandLogo.tsx`**:

1. Open `src/components/BrandLogo.tsx`.
2. Replace the `<svg>...</svg>` icon inside the badge container with your own `<svg>` or `<img src="/your-logo.png" alt="Logo" />`.
3. Update the text `"WorkLog Prime"` and tagline `"Every Hour Logged. Every Hour Billed."` if desired.
4. To update the browser tab icon (favicon) and page title, edit `index.html`.
5. To customize the header brand name inside downloaded PDF invoices, edit `src/utils/exports.ts`.

---

## Offline PDF & Export Guarantee

All PDF invoices (`downloadInvoicePDF`), PDF timesheets (`exportTimesheetPDF`), CSV files, and Excel workbooks (`exportTimesheetExcel`) are generated locally in the browser using `jsPDF` and `xlsx` (`SheetJS`) with built-in standard vector fonts — **no internet connection or external font/PDF APIs are required.**
