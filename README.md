# CloudWise

## 1. Project overview

- **Project name:** CloudWise — Service-Model and Cost Advisor
- **Student:** Harsh Tyagi
- **University roll number:** 2500320100534
- **Problem chosen:** Problem 2 — CloudWise
- **Summary:** Recommends cloud models, compares fictional ABES Cloud costs, and simulates 24-hour elastic scaling.

## 2. System parameters

All parameters are set in `backend/src/config/constants.js`.

| Parameter | Value |
|---|---:|
| Target utilisation | 70% per instance |
| Minimum instances | 1, at every hour |
| Scale-up delay | 1 hour (new instance serves traffic from the next hour) |

## 3. Technical architecture

![CloudWise Architecture](architecture.png)

*(PDF version: `architecture.pdf`)*

| Layer | Technology & platform | Service model | Why |
|---|---|---|---|
| Frontend (UI) | HTML, CSS, JavaScript on **Vercel Hobby** | PaaS (managed static hosting) | Serves static files globally over CDN with zero server management. |
| Backend (API) | Node.js & Express on **Vercel Serverless Functions (Hobby)** | PaaS (serverless managed runtime) | Runs the stateless REST API with automatic scale-to-zero and no VM management. |
| Database | **MongoDB Atlas M0 Free** | DBaaS (managed PaaS capability) | Persists saved scenarios externally so restarts never lose data. |
| Object storage | Not needed | — | Application stores JSON scenarios only, no uploaded files. |
| Code hosting | **GitHub Free** (public repository) | SaaS | Version control, commit history, and deployment source. |

## 4. Proof of zero cost

Free-tier services used: **Vercel Hobby** (frontend & serverless API), **MongoDB Atlas M0 Free**, and **GitHub Free**.

No credit or debit card was entered, and no paid or pay-as-you-go plan was started.

## 5. Scaling to 800 users

If all 800 students open CloudWise at once, the static frontend continues to load through Vercel's CDN. The single free-tier backend API instance or database connection limit would fail first. Elasticity handles this by scaling the stateless API horizontally across multiple instances (or serverless functions) behind a load balancer, paired with database connection pooling and caching.

## 6. Setup and API

### Run locally

1. Install dependencies from the root folder: `npm install`
2. Copy `backend/.env.example` to `backend/.env` and fill in your values.
3. Inside `backend`, start the server: `npm start`
4. Open `frontend/index.html` with VS Code Live Server (for local API testing, set `frontend/config.js` to `http://localhost:5000`).

### Environment variables (`backend/.env.example`)

`PORT`, `MONGODB_URI`, `FRONTEND_URL`, `ROLL_NO`, `PROBLEM_NO`, `COMMIT_SHA`

### API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Returns `roll_no`, `problem`, `commit`, and database status |
| GET | `/api/config` | System parameters and ABES Cloud rate card |
| POST | `/api/estimate` | Takes workload JSON and returns full recommendation, cost breakdown, and scaling |
| GET | `/api/scenarios` | List saved scenarios |
| POST | `/api/scenarios` | Save a scenario |
| GET | `/api/scenarios/:id` | Retrieve one saved scenario |
| POST | `/api/compare` | Compare two saved scenarios |

Example `POST /api/estimate` request:

```json
{
  "name": "College ERP workload",
  "users": 800,
  "storageGb": 100,
  "dataOutGb": 50,
  "needsOsControl": false,
  "dataMustStayOnCampus": false,
  "template": "college-erp"
}
```

## 7. Important links

- **Live demo (frontend):** https://cloudwise-hackathon-ten.vercel.app
- **Backend `/health`:** https://cloudwise-api.vercel.app/health
- **GitHub repository:** https://github.com/harshtyagikhd/CLOUD-HACKATHON-
- **Demo video (2–3 min):** https://drive.google.com/file/d/1NlkEiqrGwmbn2wSwBjSbw8OPUKAbGwIE/view?usp=sharing

## 8. Declaration

This work is my own individual submission by Harsh Tyagi (2500320100534).

**AI tools used:**
- **ChatGPT** — planning, initial code drafting, and concept clarification.
- **Antigravity** — code auditing, bug fixes, bonus features, architecture diagram export, Git setup, Vercel deployment, and demo video with AI voiceover (`en-IN-PrabhatNeural`).
