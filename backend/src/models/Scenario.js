import mongoose from "mongoose";

const scenarioSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  ownerName: { type: String, default: "Harsh Tyagi", trim: true, maxlength: 80 },
  inputs: { type: mongoose.Schema.Types.Mixed, required: true },
  estimate: { type: mongoose.Schema.Types.Mixed, required: true },
  createdAt: { type: Date, default: Date.now }
}, { versionKey: false });

export default mongoose.models.Scenario || mongoose.model("Scenario", scenarioSchema);
