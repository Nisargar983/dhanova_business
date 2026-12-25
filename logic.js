// logic.js : all the calculations of DHANOVA (no database code here)

// Government loan schemes (demo values): name, biggest loan, yearly interest %, longest time in months
const schemes = [
  { name: "PM SVANidhi", max: 50000, rate: 8, months: 36 },
  { name: "PMMY Shishu", max: 50000, rate: 10, months: 60 },
  { name: "PMMY Kishore", max: 500000, rate: 11, months: 60 },
  { name: "PMMY Tarun", max: 1000000, rate: 12, months: 84 },
  { name: "Kisan Credit Card", max: 300000, rate: 7, months: 12 }
];

// EMI = monthly payment for a loan. Formula: P*r*(1+r)^n / ((1+r)^n - 1)
function findEmi(loan, rate, months) {
  if (!loan) return 0;                              // no loan means no EMI
  const r = rate / 1200;                            // yearly % changed to monthly fraction
  const x = Math.pow(1 + r, months);                // (1+r) power n
  return (loan * r * x) / (x - 1);                  // the EMI formula
}

// Reverse of EMI: how big a loan can this EMI repay?
function findLoan(emi, rate, months) {
  const r = rate / 1200;                            // monthly interest
  const x = Math.pow(1 + r, months);                // (1+r) power n
  return (emi * (x - 1)) / (r * x);                 // same formula turned around
}

// Digital twin: try the business for 5000 imaginary months (Monte Carlo simulation)
function simulate(b, emi, demandDrop = 0, costRise = 0) {
  let seed = 42;                                    // fixed starting number, so same input gives same answer
  function random() {                               // gives a random number between 0 and 1
    seed = (seed * 16807) % 2147483647;             // standard formula to make the next number
    return seed / 2147483647;                       // bring it between 0 and 1
  }

  const runs = 5000;                                // number of imaginary months
  let lossMonths = 0;                               // counts months which made a loss
  let total = 0;                                    // adds up the profit of all months

  for (let i = 0; i < runs; i++) {                  // repeat 5000 times
    // sales can be 25% lower or 25% higher than expected
    const units = b.units * (0.75 + random() * 0.5) * (1 - demandDrop);
    // cost of one unit can be 10% lower or 10% higher than expected
    const unitCost = b.cost * (0.9 + random() * 0.2) * (1 + costRise);
    // profit = money from sales - cost of goods - fixed cost - loan EMI
    const profit = units * b.price - units * unitCost - b.fixed - emi;
    if (profit < 0) lossMonths++;                   // count the loss month
    total += profit;                                // add to total
  }

  return {
    lossChance: Math.round((lossMonths / runs) * 100), // % chance that a month is a loss
    avgProfit: Math.round(total / runs)                // average profit per month
  };
}

// Profit of a normal month, exactly as planned (used to compare with real results)
function plannedProfit(b, emi) {
  return b.units * (b.price - b.cost) - b.fixed - emi;
}

// Full report of the twin
function twinReport(b) {
  const emi = findEmi(b.loan, b.rate, b.months);    // present EMI
  const need = b.fixed + emi;                       // money that must be earned every month
  // how much can sales fall before profit becomes zero
  const margin = b.price - b.cost;                  // profit on one unit
  const maxDemandDrop = margin > 0 ? Math.max(0, Math.round((1 - need / (b.units * margin)) * 100)) : 0;
  // how much can unit cost rise before profit becomes zero
  const maxCostRise = Math.max(0, Math.round(((b.price - need / b.units) / b.cost - 1) * 100));

  return {
    emi: Math.round(emi),
    maxDemandDrop,
    maxCostRise,
    tests: [                                        // four "what if" situations
      { name: "Normal", ...simulate(b, emi) },
      { name: "Sales fall 20%", ...simulate(b, emi, 0.2) },
      { name: "Costs rise 15%", ...simulate(b, emi, 0, 0.15) },
      { name: "Both together", ...simulate(b, emi, 0.2, 0.15) }
    ]
  };
}

// Reverse financing: first find a safe EMI, then find the loan for that EMI
function recommendLoans(b, months, risk) {
  let safeEmi = 0;                                  // start from zero
  // keep adding Rs 100 while the loss chance (with 10% lower sales) stays within the risk limit
  while (simulate(b, safeEmi + 100, 0.1).lossChance <= risk) safeEmi += 100;

  const options = schemes
    // Kisan Credit Card is only for farm businesses
    .filter(s => s.name !== "Kisan Credit Card" || ["dairy", "poultry", "vegetables"].includes(b.category))
    .map(s => {
      const n = Math.min(months, s.months);         // time cannot cross the scheme limit
      // loan = smallest of: what the EMI can repay, scheme limit, money needed
      const amount = Math.round(Math.min(findLoan(safeEmi, s.rate, n), s.max, b.investment));
      return { name: s.name, rate: s.rate, months: n, amount, emi: Math.round(findEmi(amount, s.rate, n)) };
    })
    .sort((a, c) => c.amount - a.amount || a.rate - c.rate); // bigger loan first, then lower interest

  return { safeEmi, options };
}

// Monitor: compare real months with the plan
function monitor(b) {
  const emi = findEmi(b.loan, b.rate, b.months);    // present EMI
  const planned = plannedProfit(b, emi);            // what the twin expects
  const rows = b.actuals.map(a => {                 // one row for every real month
    const actual = a.revenue - a.totalCost - emi;   // real profit
    const gap = Math.round(((actual - planned) / Math.max(Math.abs(planned), 1)) * 100); // % difference
    return { month: a.month, planned: Math.round(planned), actual: Math.round(actual), gap };
  });

  const last = rows.slice(-2);                      // last two months
  const bothLow = last.length === 2 && last.every(r => r.gap < -20); // both 20% below plan
  const anyLoss = last.some(r => r.actual < 0);     // any loss in them
  let status = "No data";                           // nothing entered yet
  if (rows.length > 0) status = bothLow || anyLoss ? "Distress" : "Healthy";

  return { status, rows, causes: status === "Distress" ? diagnose(b) : [] };
}

// Average of the last 3 real months: units sold, selling price and cost of one unit
function recentAverage(b) {
  const last = b.actuals.slice(-3);                 // last three months
  const sum = key => last.reduce((t, a) => t + a[key], 0); // adds one field of those months
  const units = sum("units");                       // total units sold
  return {
    units: units / last.length,
    price: sum("revenue") / units,
    cost: (sum("totalCost") - b.fixed * last.length) / units // remove fixed cost, then divide
  };
}

// Diagnose: was it demand, price or cost?
function diagnose(b) {
  const now = recentAverage(b);                     // real recent values
  const causes = [];                                // empty list of reasons
  if (now.units < 0.85 * b.units) causes.push("Demand: sales are much lower than planned");
  if (now.price < 0.95 * b.price) causes.push("Price: selling below the planned price");
  if (now.cost > 1.1 * b.cost) causes.push("Cost: each unit costs more than planned");
  return causes;
}

// Recover: try different actions on the twin and rank them
function recoveryOptions(b) {
  const emi = findEmi(b.loan, b.rate, b.months);    // present EMI
  // EMI if we give 1.5 times more months to repay the same loan
  const longerEmi = findEmi(b.loan, b.rate, b.months * 1.5);
  const actions = [
    { name: "Continue as before", twin: b, emi },
    { name: "Reduce unit cost by 8%", twin: { ...b, cost: b.cost * 0.92 }, emi },
    { name: "Increase price by 5%", twin: { ...b, price: b.price * 1.05 }, emi },
    { name: "Reduce fixed cost by 15%", twin: { ...b, fixed: b.fixed * 0.85 }, emi },
    { name: "Repay loan over longer time", twin: b, emi: longerEmi }
  ];
  return actions
    .map(x => ({ name: x.name, ...simulate(x.twin, x.emi, 0.05) })) // test each action
    .sort((p, q) => p.lossChance - q.lossChance || q.avgProfit - p.avgProfit); // safest first
}

// Update the twin: new value = 60% of recent real value + 40% of old value
function updatedTwin(b) {
  const now = recentAverage(b);                     // real recent values
  const mix = (real, old) => Math.round((0.6 * real + 0.4 * old) * 100) / 100;
  return {
    units: mix(now.units, b.units),
    price: mix(now.price, b.price),
    cost: Math.max(mix(now.cost, b.cost), 0.01),    // cost can never be zero or negative
    version: b.version + 1                          // twin version goes up by one
  };
}

// Local market check: is there enough demand nearby?
function marketCheck(category, population, competitors) {
  const perPerson = { dairy: 12, grocery: 6, tailoring: 0.15 }[category] || 3; // units one person buys in a month
  const myUnits = Math.round((population * perPerson * 0.6) / (1 + competitors)); // my share (new shop gets 60%)
  const crowd = competitors / (population / 1000);  // competitors for every 1000 people
  const verdict = crowd < 0.5 ? "Good" : crowd < 1.5 ? "Moderate" : "Crowded";
  return { myUnits, verdict };
}

// make these functions usable in server.js
module.exports = { schemes, findEmi, twinReport, recommendLoans, monitor, diagnose, recoveryOptions, updatedTwin, marketCheck };
