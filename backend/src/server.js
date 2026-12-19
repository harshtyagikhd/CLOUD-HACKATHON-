import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import dns from "node:dns";
import apiRoutes from "./routes/api.js";

dotenv.config();

// Windows + Node.js workaround: if c-ares defaults to 127.0.0.1, SRV lookups for Atlas fail with ECONNREFUSED.
if (dns.getServers().every(ip => ip === "127.0.0.1" || ip === "::1")) {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
}

const app = express();
const PORT = process.env.PORT || 5000;
const allowedOrigins = (process.env.FRONTEND_URL || "http://127.0.0.1:5500,http://localhost:5500")
  .split(",").map(origin => origin.trim()).filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(null, false);
  }
}));
app.use(express.json({ limit: "1mb" }));

// Connect lazily / once per runtime instance (works on both Render and Vercel serverless).
let dbConnectPromise = null;
function ensureDbConnected() {
  if (!process.env.MONGODB_URI || mongoose.connection.readyState === 1) return Promise.resolve();
  if (!dbConnectPromise) {
    dbConnectPromise = mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 })
      .then(() => console.log("Connected to MongoDB Atlas"))
      .catch(error => {
        dbConnectPromise = null;
        console.error("MongoDB connection failed:", error.message);
      });
  }
  return dbConnectPromise;
}

app.use(async (req, res, next) => {
  // Only block routes that need the database or health check.
  if (req.path === "/health" || req.path.startsWith("/api/scenarios") || req.path === "/api/compare") {
    await ensureDbConnected();
  }
  next();
});

app.get("/", (req, res) => {
  res.json({ name: "CloudWise API", status: "running", health: "/health" });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    message: "CloudWise backend is running",
    roll_no: process.env.ROLL_NO || "2500320100534",
    problem: Number(process.env.PROBLEM_NO || 2),
    commit: process.env.COMMIT_SHA || (process.env.VERCEL_GIT_COMMIT_SHA ? process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7) : "set-after-github-commit"),
    database: mongoose.connection.readyState === 1 ? "connected" : "not-connected"
  });
});

app.use("/api", apiRoutes);

app.use((req, res) => res.status(404).json({ success: false, message: "API route not found." }));
app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ success: false, message: "Unexpected server error." });
});

if (process.env.MONGODB_URI) {
  ensureDbConnected();
} else {
  console.warn("MONGODB_URI is missing. Health check and estimate API still work; scenario saving needs MongoDB.");
}

export default app;

if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log(`CloudWise API running on port ${PORT}`));
}
