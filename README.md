# CloudWise — Smart Cloud Cost & Deployment Advisor

**Student:** Harsh Tyagi  
**University roll number:** 2500320100534  
**Problem chosen:** Problem 2 — CloudWise  
**Summary:** Compares cloud models, estimates fictional costs, and simulates elastic scaling.

## 1. Project overview

CloudWise is an educational cloud service-model and cost advisor. A user enters workload details and a 24-hour request curve. The app recommends a service model and deployment model, compares monthly costs using the fictional ABES Cloud rate card, and simulates elastic scaling.

All rates are fictional academic values. The application does not create real cloud resources or charge money.

## 2. System parameters

The values are kept in `backend/src/config/constants.js`.

| Parameter | Value |
|---|---:|
| Target utilisation | 70% per instance |
| Minimum instances | 1 at every hour |
| Scale-up delay | 1 hour |
| Month | 30 days / 720 hours |

Instances needed = max(1, ceiling(requests per second / (instance capacity × 0.70))).

The simulator activates at most one additional instance per hour. An instance requested during one hour serves traffic from the next hour.

## 3. Technical architecture

- Frontend: HTML, CSS and JavaScript, deployed as a static site on Vercel.
- Backend: Node.js and Express REST API, deployed as a web service on Render.
- Database: MongoDB Atlas M0 free cluster, stores saved scenarios.
- Code: public GitHub repository.

The browser sends JSON requests to the stateless Express API. The API calculates estimates and stores scenarios in MongoDB Atlas. Important data is not stored in server memory or on local server disk.

### Service models by layer

- Frontend static hosting: PaaS-style managed application hosting.
- Backend API: PaaS-style managed application hosting.
- MongoDB Atlas: managed database service (DBaaS, commonly considered a managed PaaS capability).

### Architecture diagram

See `architecture.svg`, `architecture.png`, and `architecture.pdf` in the project root. Upload `architecture.png` or `architecture.pdf` to the submission form.

## 4. Proof of zero cost

Intended services: Vercel Hobby, Render Free, MongoDB Atlas M0 Free, and GitHub Free. Use only the free plans. Do not enter a credit/debit card, enable a paid plan, or activate pay-as-you-go billing. Confirm each account's current terms before deployment. If a platform asks for a card, stop and choose another approved free option.

## 5. Scaling to 800 users

The application uses a separate frontend, stateless API and managed database. If 800 students open it together, the static frontend can be served through the hosting platform's CDN. The API or database connection/throughput is likely to become the bottleneck first. A production architecture would use horizontal API instances or serverless functions, a load balancer, connection pooling, caching where appropriate, and database capacity monitoring. Autoscaling increases compute capacity as demand rises. This student free-tier deployment is not a guarantee of 800-user production capacity; it demonstrates the architecture and simulation concepts.

## 6. Setup and API

### Backend

1. Install Node.js LTS.
2. Open a terminal in `backend`.
3. Run `npm install`.
4. Copy `.env.example` to `.env`.
5. Add your MongoDB Atlas connection string to `MONGODB_URI`.
6. Set `FRONTEND_URL=http://127.0.0.1:5500`.
7. Run `npm start`.

### Frontend

Open `frontend/index.html` with VS Code Live Server. The default API URL in `frontend/config.js` is `http://localhost:5000`.

### Environment variables

See `backend/.env.example`: `PORT`, `MONGODB_URI`, `FRONTEND_URL`, `ROLL_NO`, `PROBLEM_NO`, `COMMIT_SHA`.

Never commit `.env`.

### API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Deployment health check |
| GET | `/api/config` | System parameters and rate card |
| POST | `/api/estimate` | Calculate recommendation, cost breakdown and scaling |
| GET | `/api/scenarios` | List saved scenarios |
| POST | `/api/scenarios` | Save a scenario |
| GET | `/api/scenarios/:id` | Retrieve one scenario |
| POST | `/api/compare` | Compare exactly two saved scenarios (preserves selection order) |

### Bonus features implemented

1. **Mixed IaaS plan auto-optimiser** — automatically evaluates all combinations of reserved base-load instances plus on-demand peak instances to find the lowest monthly compute cost.
2. **48-month break-even chart** — SVG cumulative cost comparison showing the exact month where on-premise (`₹2,40,000` upfront + `₹3,000/mo` upkeep) becomes cheaper than On-demand IaaS, Reserved IaaS, Mixed IaaS, and Elastic PaaS.
3. **PDF scenario report export** — one-click **Export PDF report** button generates a clean printable summary report (`window.print()`).

### Additional bug fixes

- **Cheapest VM selection** in `chooseIaasSize()`: compares total hourly cost across Small, Medium, and Large VMs rather than picking the first single-VM fit.
- **Vercel `/scenario/:id` deep links**: dynamic `<base href="/">` guard in `frontend/index.html` and rewrite to `/index.html` in `frontend/vercel.json` so shared links load CSS/JS cleanly while keeping Live Server working locally.

Example `POST /api/estimate` body:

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

For custom traffic, send `trafficCurve` as an array of exactly 24 non-negative numbers.

## 7. Important links

- Live frontend (Vercel): add after deploying `frontend/` to Vercel.
- Backend health (Render): add after deploying `backend/` to Render (`/health`).
- GitHub repository: https://github.com/harshtyagikhd/CLOUD-HACKATHON-
- Demo video: add unlisted YouTube or Google Drive link after uploading.

## 8. Declaration

This project is an individual submission by Harsh Tyagi. AI assistance was used for planning, code drafting, debugging support and documentation. The student must review, test, understand and be able to explain all submitted code, and must declare AI use accurately in the official form.
