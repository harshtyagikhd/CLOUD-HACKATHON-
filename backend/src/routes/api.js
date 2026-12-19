import express from "express";
import mongoose from "mongoose";
import Scenario from "../models/Scenario.js";
import { SYSTEM, RATE_CARD, TRAFFIC_TEMPLATES } from "../config/constants.js";

const router = express.Router();

function numberInRange(value, min, max, field) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error(`${field} must be a number between ${min} and ${max}.`);
  }
  return n;
}

function normaliseWorkload(body) {
  const users = numberInRange(body.users, 1, 1000000, "Users");
  const storageGb = numberInRange(body.storageGb ?? 0, 0, 1000000, "Storage GB");
  const dataOutGb = numberInRange(body.dataOutGb ?? 0, 0, 1000000, "Data-out GB");
  let traffic = body.trafficCurve;

  if (!Array.isArray(traffic) && body.template && TRAFFIC_TEMPLATES[body.template]) {
    traffic = TRAFFIC_TEMPLATES[body.template];
  }
  if (!Array.isArray(traffic)) traffic = TRAFFIC_TEMPLATES["college-erp"];
  if (traffic.length !== 24) throw new Error("Traffic curve must contain exactly 24 hourly values.");
  traffic = traffic.map((v, i) => numberInRange(v, 0, 1000000, `Traffic hour ${i + 1}`));

  return {
    name: String(body.name || "My CloudWise Scenario").trim().slice(0, 80),
    users,
    storageGb,
    dataOutGb,
    needsOsControl: Boolean(body.needsOsControl),
    dataMustStayOnCampus: Boolean(body.dataMustStayOnCampus),
    trafficCurve: traffic
  };
}

function chooseIaasSize(peakRps) {
  const sizes = Object.entries(RATE_CARD.iaas);
  // Choose the cheapest VM tier for the peak traffic; break ties toward fewer larger VMs.
  return sizes
    .map(entry => {
      const [key, item] = entry;
      const instances = requiredInstances(peakRps, item.capacity);
      return { key, item, instances, hourlyCost: instances * item.pricePerHour };
    })
    .sort((a, b) => a.hourlyCost - b.hourlyCost || a.instances - b.instances)[0];
}

function calculateMixedIaasPlan(traffic, size) {
  const hourlyRequired = traffic.map(rps => requiredInstances(rps, size.capacity));
  const peakInstances = Math.max(...hourlyRequired);
  const storagePerMo = 0;
  let best = null;

  for (let reservedCount = 0; reservedCount <= peakInstances; reservedCount++) {
    const reservedCompute = reservedCount * size.pricePerHour * (1 - RATE_CARD.reservedDiscount) * SYSTEM.billingHoursPerMonth;
    const onDemandInstanceHoursPerDay = hourlyRequired.reduce((sum, needed) => sum + Math.max(0, needed - reservedCount), 0);
    const onDemandCompute = onDemandInstanceHoursPerDay * size.pricePerHour * SYSTEM.daysPerMonth;
    const totalCompute = reservedCompute + onDemandCompute;

    if (!best || totalCompute < best.compute) {
      best = {
        reservedInstances: reservedCount,
        maxOnDemandInstances: Math.max(0, peakInstances - reservedCount),
        peakInstances,
        reservedCompute: Math.round(reservedCompute * 100) / 100,
        onDemandCompute: Math.round(onDemandCompute * 100) / 100,
        compute: Math.round(totalCompute * 100) / 100,
        storage: storagePerMo,
        instanceName: size.name
      };
    }
  }
  return best;
}

function calculateBreakEven(monthlyTotals, maxMonths = 48) {
  const upfront = RATE_CARD.onPremise.serverPurchasePrice;
  const upkeep = RATE_CARD.onPremise.monthlyPowerAndUpkeep;
  const series = [];
  let breakEvenVsPaas = null;
  let breakEvenVsOnDemand = null;
  let breakEvenVsReserved = null;
  let breakEvenVsMixed = null;

  for (let month = 1; month <= maxMonths; month++) {
    const onPrem = Math.round((upfront + upkeep * month) * 100) / 100;
    const paas = Math.round(monthlyTotals.paas * month * 100) / 100;
    const onDemand = Math.round(monthlyTotals.iaas * month * 100) / 100;
    const reserved = Math.round(monthlyTotals.reserved * month * 100) / 100;
    const mixed = Math.round(monthlyTotals.mixed * month * 100) / 100;

    if (breakEvenVsPaas === null && onPrem <= paas) breakEvenVsPaas = month;
    if (breakEvenVsOnDemand === null && onPrem <= onDemand) breakEvenVsOnDemand = month;
    if (breakEvenVsReserved === null && onPrem <= reserved) breakEvenVsReserved = month;
    if (breakEvenVsMixed === null && onPrem <= mixed) breakEvenVsMixed = month;

    series.push({ month, onPrem, paas, onDemand, reserved, mixed });
  }

  return {
    horizonMonths: maxMonths,
    upfrontServerCost: upfront,
    monthlyUpkeep: upkeep,
    breakEvenMonths: {
      paas: breakEvenVsPaas,
      onDemandIaas: breakEvenVsOnDemand,
      reservedIaas: breakEvenVsReserved,
      mixedIaas: breakEvenVsMixed
    },
    series
  };
}

function requiredInstances(requests, capacity) {
  return Math.max(
    SYSTEM.minimumInstances,
    Math.ceil(requests / (capacity * SYSTEM.targetUtilisation))
  );
}

function simulateScaling(traffic, capacity) {
  const required = traffic.map(v => requiredInstances(v, capacity));
  const peakInstances = Math.max(...required);
  let active = SYSTEM.minimumInstances;
  const rows = [];
  let scaledInstanceHours = 0;
  let fixedInstanceHours = 0;
  let wastedFixedCapacity = 0;
  let totalFixedCapacity = 0;
  let totalActualCapacity = 0;
  const slaBreachHours = [];

  for (let hour = 0; hour < 24; hour++) {
    // A scale-up requested in the previous hour becomes active now.
    if (hour > 0 && required[hour - 1] > active) {
      active = Math.min(required[hour - 1], active + 1);
    }
    // Scale down immediately when fewer instances are needed.
    if (required[hour] < active) active = Math.max(SYSTEM.minimumInstances, required[hour]);

    const needed = required[hour];
    const servedCapacity = active * capacity * SYSTEM.targetUtilisation;
    const demand = traffic[hour];
    const breach = demand > servedCapacity;
    if (breach) slaBreachHours.push(hour);

    rows.push({
      hour,
      requestsPerSecond: demand,
      instancesNeeded: needed,
      activeInstances: active,
      fixedPeakInstances: peakInstances,
      slaBreach: breach
    });

    scaledInstanceHours += active;
    fixedInstanceHours += peakInstances;
    totalFixedCapacity += peakInstances * capacity * SYSTEM.targetUtilisation;
    totalActualCapacity += active * capacity * SYSTEM.targetUtilisation;
    wastedFixedCapacity += Math.max(0, peakInstances * capacity * SYSTEM.targetUtilisation - demand);
  }

  const overProvisioningWastePercent = totalFixedCapacity === 0
    ? 0
    : Math.round((wastedFixedCapacity / totalFixedCapacity) * 10000) / 100;
  const scaledCost = scaledInstanceHours * RATE_CARD.paas.pricePerHour * SYSTEM.daysPerMonth;
  const fixedCost = fixedInstanceHours * RATE_CARD.paas.pricePerHour * SYSTEM.daysPerMonth;

  return {
    capacityPerInstance: capacity,
    peakInstances,
    rows,
    slaBreachHours,
    overProvisioningWastePercent,
    scaledInstanceHoursPerDay: scaledInstanceHours,
    fixedInstanceHoursPerDay: fixedInstanceHours,
    monthlyScaledComputeCost: scaledCost,
    monthlyFixedComputeCost: fixedCost,
    monthlyMoneySaved: Math.max(0, fixedCost - scaledCost),
    monthlyStorageCost: 0,
    monthlyTransferCost: 0
  };
}

function calculateRecommendation(input) {
  let serviceModel;
  let serviceReason;
  if (input.needsOsControl) {
    serviceModel = "IaaS";
    serviceReason = "OS-level control is required, so virtual machines provide the needed control over the operating system.";
  } else if (input.users >= 500) {
    serviceModel = "SaaS";
    serviceReason = "The workload is a user-facing application with many users and no stated OS-level control requirement; a subscription-style SaaS model is suitable.";
  } else {
    serviceModel = "PaaS";
    serviceReason = "The workload can run on a managed application platform, reducing infrastructure administration.";
  }

  let deploymentModel;
  let deploymentReason;
  if (input.dataMustStayOnCampus) {
    deploymentModel = "Private Cloud";
    deploymentReason = "The data must remain on campus, so a private cloud gives the organisation greater control over where data is hosted.";
  } else if (input.users >= 500) {
    deploymentModel = "Hybrid Cloud";
    deploymentReason = "A hybrid model can keep sensitive workloads controlled while using public-cloud capacity for changing demand.";
  } else {
    deploymentModel = "Public Cloud";
    deploymentReason = "No campus-only data constraint was specified, so shared public-cloud infrastructure is a cost-effective starting point.";
  }

  return { serviceModel, serviceReason, deploymentModel, deploymentReason };
}

function buildEstimate(input) {
  const peakRps = Math.max(...input.trafficCurve);
  const chosenIaas = chooseIaasSize(peakRps);
  const sizeKey = chosenIaas.key;
  const size = chosenIaas.item;
  const iaasInstances = chosenIaas.instances;
  const storageCost = input.storageGb * RATE_CARD.storagePerGbMonth;
  const transferCost = input.dataOutGb * RATE_CARD.dataTransferOutPerGb;
  const iaasCompute = iaasInstances * size.pricePerHour * SYSTEM.billingHoursPerMonth;
  const reservedCompute = iaasCompute * (1 - RATE_CARD.reservedDiscount);
  const mixedPlan = calculateMixedIaasPlan(input.trafficCurve, size);
  const paasSimulation = simulateScaling(input.trafficCurve, RATE_CARD.paas.capacity);
  const paasCompute = paasSimulation.monthlyScaledComputeCost;
  const paasFixedCompute = paasSimulation.monthlyFixedComputeCost;
  const saasCompute = input.users * RATE_CARD.saas.pricePerUserPerMonth;
  const onPremCompute = RATE_CARD.onPremise.serverPurchasePrice / RATE_CARD.onPremise.amortisationMonths
    + RATE_CARD.onPremise.monthlyPowerAndUpkeep;

  const options = [
    { id: "iaas", name: "On-demand IaaS", compute: iaasCompute, storage: storageCost, transfer: transferCost, total: iaasCompute + storageCost + transferCost, detail: `${iaasInstances} × ${size.name} for 720 hours` },
    { id: "reserved", name: "Reserved IaaS", compute: reservedCompute, storage: storageCost, transfer: transferCost, total: reservedCompute + storageCost + transferCost, detail: `40% discount; reserved for all 720 hours (${iaasInstances} × ${size.name})` },
    { id: "mixed", name: "Mixed IaaS plan", compute: mixedPlan.compute, storage: storageCost, transfer: transferCost, total: mixedPlan.compute + storageCost + transferCost, detail: `${mixedPlan.reservedInstances} reserved base + up to ${mixedPlan.maxOnDemandInstances} on-demand peak (${size.name})` },
    { id: "paas", name: "Elastic PaaS", compute: paasCompute, storage: storageCost, transfer: transferCost, total: paasCompute + storageCost + transferCost, detail: `24-hour scale simulation repeated for 30 days; ${paasSimulation.peakInstances} peak instances` },
    { id: "saas", name: "SaaS subscription", compute: saasCompute, storage: storageCost, transfer: transferCost, total: saasCompute + storageCost + transferCost, detail: `${input.users} users × ₹150 per user per month` },
    { id: "onprem", name: "On-premise", compute: onPremCompute, storage: 0, transfer: 0, total: onPremCompute, detail: "₹2,40,000 server amortised over 36 months + ₹3,000 monthly upkeep" }
  ].map(option => Object.fromEntries(Object.entries(option).map(([k, v]) => [k, typeof v === "number" ? Math.round(v * 100) / 100 : v])));

  const breakEven = calculateBreakEven({
    iaas: iaasCompute + storageCost + transferCost,
    reserved: reservedCompute + storageCost + transferCost,
    mixed: mixedPlan.compute + storageCost + transferCost,
    paas: paasCompute + storageCost + transferCost
  }, 48);

  const recommendation = calculateRecommendation(input);
  const cheapest = [...options].sort((a, b) => a.total - b.total)[0];

  return {
    input,
    recommendation,
    peakRequestsPerSecond: peakRps,
    iaas: { size: sizeKey, instanceName: size.name, capacity: size.capacity, instances: iaasInstances },
    mixedPlan: {
      ...mixedPlan,
      storage: storageCost,
      transfer: transferCost,
      total: Math.round((mixedPlan.compute + storageCost + transferCost) * 100) / 100,
      savedVsOnDemand: Math.round(Math.max(0, iaasCompute - mixedPlan.compute) * 100) / 100,
      savedVsReserved: Math.round(Math.max(0, reservedCompute - mixedPlan.compute) * 100) / 100
    },
    costs: options,
    cheapestOption: cheapest.name,
    breakEven,
    scaling: {
      ...paasSimulation,
      monthlyStorageCost: storageCost,
      monthlyTransferCost: transferCost,
      monthlyScaledTotal: paasCompute + storageCost + transferCost,
      monthlyFixedTotal: paasFixedCompute + storageCost + transferCost
    },
    rateCard: {
      iaas: RATE_CARD.iaas,
      reservedDiscount: RATE_CARD.reservedDiscount,
      paas: RATE_CARD.paas,
      saas: RATE_CARD.saas,
      storagePerGbMonth: RATE_CARD.storagePerGbMonth,
      dataTransferOutPerGb: RATE_CARD.dataTransferOutPerGb,
      onPremise: RATE_CARD.onPremise
    },
    systemParameters: SYSTEM
  };
}

router.get("/config", (req, res) => {
  res.json({ systemParameters: SYSTEM, rateCard: RATE_CARD, templates: Object.keys(TRAFFIC_TEMPLATES) });
});

router.post("/estimate", (req, res) => {
  try {
    const input = normaliseWorkload(req.body);
    res.json({ success: true, estimate: buildEstimate(input) });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.get("/scenarios", async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, message: "Database is not connected yet. Check MONGODB_URI." });
    }
    const scenarios = await Scenario.find().sort({ createdAt: -1 }).limit(50).select("name ownerName createdAt");
    res.json({ success: true, scenarios });
  } catch (error) {
    res.status(500).json({ success: false, message: "Could not load scenarios." });
  }
});

router.post("/scenarios", async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, message: "Database is not connected. Add MONGODB_URI to backend environment variables." });
    }
    const input = normaliseWorkload(req.body);
    const estimate = buildEstimate(input);
    const scenario = await Scenario.create({
      name: input.name,
      ownerName: String(req.body.ownerName || "Harsh Tyagi").slice(0, 80),
      inputs: input,
      estimate
    });
    res.status(201).json({ success: true, scenario: { id: scenario._id, name: scenario.name, createdAt: scenario.createdAt } });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.get("/scenarios/:id", async (req, res) => {
  try {
    if (!mongoose.connection.readyState) {
      return res.status(503).json({ success: false, message: "Database is not connected." });
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid scenario ID." });
    }
    const scenario = await Scenario.findById(req.params.id);
    if (!scenario) return res.status(404).json({ success: false, message: "Scenario not found." });
    res.json({ success: true, scenario });
  } catch {
    res.status(500).json({ success: false, message: "Could not load scenario." });
  }
});

router.post("/compare", async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, message: "Database is not connected." });
    }
    const ids = req.body.ids;
    if (!Array.isArray(ids) || ids.length !== 2 || ids.some(id => !mongoose.isValidObjectId(id))) {
      return res.status(400).json({ success: false, message: "Provide exactly two valid scenario IDs." });
    }
    const scenarios = await Scenario.find({ _id: { $in: ids } });
    if (scenarios.length !== 2) return res.status(404).json({ success: false, message: "Both scenarios must exist." });
    const ordered = ids.map(id => scenarios.find(s => String(s._id) === String(id)));
    res.json({
      success: true,
      comparison: ordered.map(s => ({
        id: s._id,
        name: s.name,
        users: s.inputs.users,
        peakRequestsPerSecond: s.estimate.peakRequestsPerSecond,
        serviceModel: s.estimate.recommendation.serviceModel,
        deploymentModel: s.estimate.recommendation.deploymentModel,
        cheapestOption: s.estimate.cheapestOption,
        costs: s.estimate.costs
      }))
    });
  } catch {
    res.status(500).json({ success: false, message: "Could not compare scenarios." });
  }
});

export default router;
