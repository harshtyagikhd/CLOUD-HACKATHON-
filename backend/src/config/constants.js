// Official CloudWise problem-statement parameters and fictional ABES rate card.
// Keep all values here so the evaluator can find and verify them easily.
export const SYSTEM = Object.freeze({
  targetUtilisation: 0.70,
  minimumInstances: 1,
  scaleUpDelayHours: 1,
  billingHoursPerMonth: 720,
  daysPerMonth: 30
});

export const RATE_CARD = Object.freeze({
  iaas: {
    small: { name: "IaaS VM Small", pricePerHour: 4, capacity: 100, vcpu: 2, ramGb: 4 },
    medium: { name: "IaaS VM Medium", pricePerHour: 8, capacity: 200, vcpu: 4, ramGb: 8 },
    large: { name: "IaaS VM Large", pricePerHour: 16, capacity: 400, vcpu: 8, ramGb: 16 }
  },
  reservedDiscount: 0.40,
  paas: { name: "PaaS app instance", pricePerHour: 6, capacity: 150 },
  saas: { pricePerUserPerMonth: 150 },
  onPremise: { serverPurchasePrice: 240000, amortisationMonths: 36, monthlyPowerAndUpkeep: 3000 },
  storagePerGbMonth: 2,
  dataTransferOutPerGb: 5
});

export const TRAFFIC_TEMPLATES = {
  "college-erp": [12,10,8,7,6,8,18,35,55,70,85,90,78,72,80,95,88,75,60,48,35,25,18,14],
  "food-delivery": [8,6,5,4,4,7,15,25,35,30,28,35,55,70,62,50,45,55,85,100,95,75,40,18],
  "steady": Array(24).fill(40)
};
