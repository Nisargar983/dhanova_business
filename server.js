// server.js : receives requests from the web page / Postman and talks to MongoDB

const express = require("express");                     // Express: makes the web server
const { MongoClient, ObjectId } = require("mongodb");   // MongoDB driver
const crypto = require("crypto");                       // built in: to hide passwords and make tokens
const logic = require("./logic");                       // our calculations

// ====== MONGODB CONNECTION (change only this line if needed) ======
// MongoDB installed on this laptop : keep it as it is
// MongoDB Atlas (online)           : paste your "mongodb+srv://..." string between the quotes
const MONGO_URL = process.env.MONGO_URL || "mongodb://127.0.0.1:27017"; // Render gives MONGO_URL
const PORT = process.env.PORT || 3000;                  // Render gives PORT, laptop uses 3000

const app = express();                                  // create the server
app.use(express.json());                                // read JSON sent in the request
app.use(express.static(__dirname + "/public"));                      // send index.html, style.css, script.js

const client = new MongoClient(MONGO_URL);             // connect using the address above
const db = client.db("dhanova");                        // database name
const users = db.collection("users");                   // collection of users
const businesses = db.collection("businesses");         // collection of businesses

// never store the real password, store a scrambled form of it (hash)
const hash = (password, salt) => crypto.scryptSync(password, salt, 32).toString("hex");

// ---------- Register and Login ----------
app.post("/register", async (req, res) => {             // POST /register
  const { name, email, password } = req.body;           // take the values sent
  if (!name || !email || !password || password.length < 6)
    return res.status(400).json({ error: "Give name, email and password (6+ letters)" });
  if (await users.findOne({ email }))                   // is the email already used?
    return res.status(409).json({ error: "Email already registered" });
  const salt = crypto.randomBytes(16).toString("hex");  // random text mixed with the password
  await users.insertOne({ name, email, salt, password: hash(password, salt) }); // save the user
  res.status(201).json({ message: "Registered" });      // 201 = created
});

app.post("/login", async (req, res) => {                // POST /login
  const { email, password } = req.body;                 // values typed by user
  const user = await users.findOne({ email });          // find the user
  if (!user || hash(String(password), user.salt) !== user.password) // compare the hashes
    return res.status(401).json({ error: "Wrong email or password" });
  const token = crypto.randomBytes(24).toString("hex"); // token = entry pass for this user
  await users.updateOne({ _id: user._id }, { $set: { token } }); // save the token
  res.json({ token, name: user.name });                 // give it to the user
});

// check the token: this runs before every route written below
app.use(async (req, res, next) => {
  const token = req.headers.token;                      // token sent in the header
  const user = token && (await users.findOne({ token })); // whose token is it?
  if (!user) return res.status(401).json({ error: "Please login" });
  req.userId = user._id;                                // remember who is calling
  next();                                               // go to the actual route
});

// ---------- Plan ----------
app.post("/market", (req, res) => {                     // local market check
  const { category, population, competitors } = req.body;
  if (!(population > 0) || !(competitors >= 0))
    return res.status(400).json({ error: "Give population and competitors" });
  res.json(logic.marketCheck(category, population, competitors));
});

// take only the business fields, and check them
function readBusiness(body) {
  const b = { name: body.name, category: body.category, village: body.village };
  for (const key of ["investment", "price", "units", "cost", "fixed"]) b[key] = Number(body[key]);
  const ok = b.name && b.investment > 0 && b.price > 0 && b.units > 0 && b.cost > 0 && b.fixed >= 0;
  return ok ? b : null;                                 // null means wrong input
}

app.post("/businesses", async (req, res) => {           // CREATE a business (its digital twin)
  const b = readBusiness(req.body);
  if (!b) return res.status(400).json({ error: "Fill all fields with positive numbers" });
  // new business: belongs to this user, no loan yet, no monthly data yet
  Object.assign(b, { userId: req.userId, loan: 0, rate: 0, months: 0, version: 1, actuals: [] });
  const result = await businesses.insertOne(b);         // save in MongoDB
  res.status(201).json({ _id: result.insertedId });     // send back its id
});

app.get("/businesses", async (req, res) => {            // READ all my businesses
  res.json(await businesses.find({ userId: req.userId }).toArray());
});

// for every route having :id, first load that business (only if it is mine)
app.param("id", async (req, res, next, id) => {
  if (ObjectId.isValid(id))                             // is it a proper MongoDB id?
    req.business = await businesses.findOne({ _id: new ObjectId(id), userId: req.userId });
  if (!req.business) return res.status(404).json({ error: "Business not found" });
  next();
});

// small helper to change some fields of the loaded business
const save = (req, changes) => businesses.updateOne({ _id: req.business._id }, { $set: changes });

app.get("/businesses/:id", (req, res) => res.json(req.business)); // READ one

app.put("/businesses/:id", async (req, res) => {        // UPDATE
  const b = readBusiness(req.body);
  if (!b) return res.status(400).json({ error: "Fill all fields with positive numbers" });
  await save(req, b);
  res.json({ message: "Updated" });
});

app.delete("/businesses/:id", async (req, res) => {     // DELETE
  await businesses.deleteOne({ _id: req.business._id });
  res.json({ message: "Deleted" });
});

app.get("/businesses/:id/twin", (req, res) => res.json(logic.twinReport(req.business))); // run the twin

// ---------- Finance ----------
app.post("/businesses/:id/loans", (req, res) => {       // which loan is safe?
  const months = Number(req.body.months) || 36;         // repay time (36 if not given)
  const risk = Number(req.body.risk) || 10;             // allowed loss chance in %
  if (months < 6 || months > 120 || risk < 1 || risk > 50)
    return res.status(400).json({ error: "Months 6-120 and risk 1-50" });
  res.json(logic.recommendLoans(req.business, months, risk));
});

app.post("/businesses/:id/accept", async (req, res) => { // choose a loan
  const s = logic.schemes.find(x => x.name === req.body.scheme); // find the scheme
  const amount = Number(req.body.amount);
  const months = Number(req.body.months);
  if (!s || !(amount > 0 && amount <= s.max) || !(months > 0 && months <= s.months))
    return res.status(400).json({ error: "Invalid scheme, amount or months" });
  await save(req, { scheme: s.name, loan: amount, rate: s.rate, months }); // store loan details
  res.json({ message: "Loan saved", emi: Math.round(logic.findEmi(amount, s.rate, months)) });
});

// ---------- Monitor ----------
app.post("/businesses/:id/actuals", async (req, res) => { // add one real month
  const a = {};
  for (const key of ["month", "units", "revenue", "totalCost"]) a[key] = Number(req.body[key]);
  if (!(a.month >= 1 && a.units > 0 && a.revenue >= 0 && a.totalCost >= 0))
    return res.status(400).json({ error: "Give month, units, revenue and total cost" });
  if (req.business.actuals.some(x => x.month === a.month))
    return res.status(409).json({ error: "Month already added" });
  const all = [...req.business.actuals, a].sort((x, y) => x.month - y.month); // keep in month order
  await save(req, { actuals: all });
  res.status(201).json({ message: "Month saved" });
});

app.get("/businesses/:id/monitor", (req, res) => res.json(logic.monitor(req.business))); // compare

// ---------- Recover ----------
app.get("/businesses/:id/recover", (req, res) => {      // suggest actions
  const causes = req.business.actuals.length ? logic.diagnose(req.business) : [];
  res.json({ causes, options: logic.recoveryOptions(req.business) });
});

app.post("/businesses/:id/update-twin", async (req, res) => { // learn from real data
  if (req.business.actuals.length < 3)
    return res.status(400).json({ error: "Need at least 3 months of data" });
  const changes = logic.updatedTwin(req.business);
  await save(req, changes);
  res.json(changes);
});

// connect to MongoDB first, then start the server
client.connect()
  .then(() => {                                         // connection worked
    console.log("MongoDB connected");
    app.listen(PORT, () => console.log("DHANOVA running at http://localhost:" + PORT));
  })
  .catch(error => {                                     // connection failed
    console.log("MongoDB NOT connected:", error.message);
    process.exit(1);                                    // stop the program
  });
