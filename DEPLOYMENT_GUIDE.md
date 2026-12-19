# CloudWise deployment checklist

Do not enter a payment card or enable paid usage. Use only the approved free plans in the hackathon PDF. If any service asks for a card, stop and ask the faculty coordinator for an approved alternative.

## 1. MongoDB Atlas

1. Create an account and choose the M0 Free cluster.
2. Create a database user and save its password privately.
3. Add the required network access entry. For a student demo, Atlas may allow `0.0.0.0/0`; use a strong database password and never share it.
4. Copy the connection string and replace the username/password placeholders.
5. Add the database name `cloudwise`.
6. Put the complete string into `backend/.env` as `MONGODB_URI=...`.
7. Never paste the URI into GitHub or chat.

## 2. Test locally

1. In a terminal, enter `backend`.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and fill in the database connection.
4. Run `npm start`.
5. Visit `http://localhost:5000/health`.
6. Open the frontend with VS Code Live Server. `frontend/config.js` should point to `http://localhost:5000`.

## 3. Deploy backend to Render

1. Push the project to your own public GitHub repository.
2. Create a Render Web Service from that repository.
3. Set Root Directory to `backend`.
4. Build command: `npm install`
5. Start command: `npm start`
6. Add environment variables from `.env` in Render's dashboard. Do not add `.env` to GitHub.
7. Set `FRONTEND_URL` to your deployed Vercel frontend origin.
8. Deploy and test `https://YOUR-RENDER-SERVICE.onrender.com/health`.

Render free services may sleep after inactivity and take time to wake. Confirm the current free-tier rules and keep the app live as instructed.

## 4. Deploy frontend to Vercel

1. Before deploying, edit `frontend/config.js` and replace `http://localhost:5000` with your Render backend URL.
2. Import the same GitHub repository into Vercel.
3. Set the Root Directory to `frontend`.
4. Use no build command; the project is static HTML/CSS/JS.
5. Deploy and test the dashboard, estimate form and saved scenarios.
6. If Vercel asks for a paid plan or card, stop.

## 5. After deployment

- Set `FRONTEND_URL` in Render to the exact Vercel site origin.
- Test `/health`, `/api/config`, `/api/estimate`, scenario save/open and compare.
- Update README links, architecture image export, and demo video.
- Make your own Git commits during the hackathon window. Do not make post-deadline commits if the rules prohibit them.
