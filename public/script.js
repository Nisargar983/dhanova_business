// script.js : sends requests to the server and shows the answers on the page

let token = "";                                       // login pass, filled after login
let id = "";                                          // id of the opened business

const $ = x => document.getElementById(x);            // short form to get an element
const val = x => $(x).value;                          // short form to get what user typed

// one common function to call the server
async function api(method, url, body) {
  const res = await fetch(url, {                      // fetch sends the request
    method,                                           // GET, POST or DELETE
    headers: { "Content-Type": "application/json", token }, // we send JSON and the token
    body: body && JSON.stringify(body)                // change object into JSON text
  });
  const data = await res.json();                      // read the answer
  $("message").textContent = data.error || data.message || ""; // show message
  if (!res.ok) throw new Error(data.error);           // stop here if there is an error
  return data;
}

// stops user text from being treated as HTML (safety)
const safe = text => String(text).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

// makes an HTML table from headings and rows
const table = (heads, rows) =>
  "<table><tr>" + heads.map(h => `<th>${h}</th>`).join("") + "</tr>" +
  rows.map(r => "<tr>" + r.map(c => `<td>${c}</td>`).join("") + "</tr>").join("") + "</table>";

// ---------- login ----------
async function register() {
  await api("POST", "/register", { name: val("name"), email: val("email"), password: val("password") });
}

async function login() {
  const data = await api("POST", "/login", { email: val("email"), password: val("password") });
  token = data.token;                                 // keep the token
  $("authBox").hidden = true;                         // hide login box
  $("app").hidden = false;                            // show the application
  showList();                                         // load businesses
}

function logout() {
  location.reload();                                  // reload clears the token
}

// ---------- business ----------
async function addBusiness() {
  await api("POST", "/businesses", {
    name: val("bname"), category: val("category"), village: val("village"),
    investment: val("investment"), price: val("price"), units: val("units"),
    cost: val("cost"), fixed: val("fixed")
  });
  showList();                                         // refresh the list
}

async function checkMarket() {
  const m = await api("POST", "/market", {
    category: val("category"), population: Number(val("population")), competitors: Number(val("competitors"))
  });
  $("message").textContent = `Market: ${m.verdict}. You may sell about ${m.myUnits} units a month.`;
}

async function showList() {
  const list = await api("GET", "/businesses");       // get my businesses
  $("list").innerHTML = list.map(b =>                 // make one line for each
    `<p>${safe(b.name)} (${safe(b.category)}), twin version ${b.version}
       <button onclick="openBusiness('${b._id}')">Open</button>
       <button onclick="removeBusiness('${b._id}')">Delete</button></p>`
  ).join("") || "No businesses yet";
}

async function openBusiness(businessId) {
  const b = await api("GET", "/businesses/" + businessId);
  id = b._id;                                         // remember which one is open
  $("title").textContent = b.name;                    // show its name
  $("details").hidden = false;                        // show the four stages
  ["twin", "loans", "monitor", "recover"].forEach(x => $(x).innerHTML = ""); // clear old results
}

async function removeBusiness(businessId) {
  await api("DELETE", "/businesses/" + businessId);
  $("details").hidden = true;
  showList();
}

// ---------- 1. Plan ----------
async function showTwin() {
  const t = await api("GET", `/businesses/${id}/twin`);
  $("twin").innerHTML =
    `<p>Present EMI: Rs ${t.emi}</p>
     <p>Survives sales fall up to ${t.maxDemandDrop}% and cost rise up to ${t.maxCostRise}%</p>` +
    table(["Situation", "Loss chance %", "Average monthly profit"],
      t.tests.map(x => [x.name, x.lossChance, x.avgProfit]));
}

// ---------- 2. Finance ----------
async function findLoans() {
  const data = await api("POST", `/businesses/${id}/loans`, { months: val("months"), risk: val("risk") });
  $("loans").innerHTML = `<p>Safe EMI: Rs ${data.safeEmi}</p>` +
    table(["Scheme", "Rate %", "Months", "Loan", "EMI", ""],
      data.options.map(o => [o.name, o.rate, o.months, o.amount, o.emi,
        `<button onclick="choose('${o.name}', ${o.amount}, ${o.months})">Choose</button>`]));
}

async function choose(scheme, amount, months) {
  await api("POST", `/businesses/${id}/accept`, { scheme, amount, months });
}

// ---------- 3. Monitor ----------
async function addMonth() {
  await api("POST", `/businesses/${id}/actuals`, {
    month: val("month"), units: val("sold"), revenue: val("revenue"), totalCost: val("totalCost")
  });
}

async function showMonitor() {
  const m = await api("GET", `/businesses/${id}/monitor`);
  $("monitor").innerHTML = `<p><b>Status: ${m.status}</b></p><p>${m.causes.join("<br>")}</p>` +
    table(["Month", "Planned profit", "Real profit", "Difference %"],
      m.rows.map(r => [r.month, r.planned, r.actual, r.gap]));
}

// ---------- 4. Recover ----------
async function showRecover() {
  const data = await api("GET", `/businesses/${id}/recover`);
  $("recover").innerHTML = `<p>${data.causes.join("<br>") || "No major cause found"}</p>` +
    table(["Action (best first)", "Loss chance %", "Average monthly profit"],
      data.options.map(o => [o.name, o.lossChance, o.avgProfit]));
}

async function updateTwin() {
  const t = await api("POST", `/businesses/${id}/update-twin`);
  await showList();                                   // refresh first, so the message below stays
  $("message").textContent = `Twin updated to version ${t.version}: units ${t.units}, price ${t.price}, cost ${t.cost}`;
}
