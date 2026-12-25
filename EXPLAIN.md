# DHANOVA: how to explain it to sir

## Run it
1. Install Node.js and MongoDB Community Server (MongoDB Compass is useful to show the data). For Atlas, paste your connection string in the MONGO_URL line of server.js.
2. Open this folder in VS Code and open a terminal.
3. `npm install`
4. `npm start`
5. Open http://localhost:3000
6. Postman: Import `DHANOVA.postman_collection.json`, then run the requests from top to bottom.
   Register gives an error the second time because the email already exists. Delete the `dhanova` database in Compass to start fresh.

## One line answer: what is the project?
It helps a small business owner plan the business, take a safe loan, compare real results with the plan, and recover when there is trouble.

## Files (explain in this order)
| File | What it does |
|---|---|
| public/index.html | The page: text boxes and buttons |
| public/style.css | Colours and spacing |
| public/script.js | Sends requests with fetch and shows the answers |
| server.js | Receives requests, checks them, reads and writes MongoDB |
| logic.js | All calculations |

## Flow of one click (learn this well)
Button "Create" -> addBusiness() in script.js -> fetch sends POST /businesses -> server.js checks the token ->
readBusiness() checks the values -> insertOne() saves in MongoDB -> server sends JSON back -> showList() updates the page.

## Database
- Database `dhanova`, two collections.
- `users`: name, email, salt, password (hashed), token.
- `businesses`: userId, name, category, village, investment, price, units, cost, fixed, loan, rate, months, scheme, version, actuals (a list of months kept inside the business).

## The four stages
1. **Plan**: the digital twin is a copy of the business in numbers. It tries 5000 imaginary months where sales and cost go up and down, and counts how many made a loss.
2. **Finance**: it first finds the biggest EMI that is still safe, then finds the loan for that EMI in each scheme.
3. **Monitor**: real profit is compared with planned profit. Distress = last two months both 20% below plan, or a loss in either of them.
4. **Recover**: it tries five actions on the twin and puts the safest first. "Update twin" mixes 60% real and 40% old values.

## One example to do by hand
Price 45, cost 33, units 3000, fixed 20000, no loan.
Planned profit = 3000 x (45 - 33) - 20000 = Rs 16,000 per month.
Sales can fall by 1 - 20000 / 36000 = 44% before profit becomes zero.

## Questions sir may ask
- **Why Node.js?** A browser cannot connect to MongoDB directly. Node.js runs JavaScript on the server.
- **Why Express?** It makes routes such as app.get and app.post very short.
- **What is REST API?** URLs that work with GET (read), POST (create), PUT (update), DELETE (remove).
- **What is JSON?** Text format used to send data between page and server.
- **What is async / await?** Database and network work takes time; await waits for it to finish.
- **What is middleware?** A function that runs before the route. Ours checks the token.
- **What is app.param?** Code that runs for every route with :id. It loads the business only if it belongs to the user.
- **What is hashing and salt?** The password is scrambled one way. Salt is random text so same passwords look different.
- **Status codes?** 200 OK, 201 created, 400 wrong input, 401 not logged in, 404 not found, 409 already exists.
- **Why MongoDB?** It stores data like JavaScript objects, so no tables or joins are needed.
- **What is Monte Carlo?** Repeating an experiment with random values many times and counting the results.
- **Why seed = 42?** So the same input always gives the same result during the demo.
- **Limitations?** Loan scheme and market values are demo data. No HTTPS, and the token does not expire.

## Change these in your report
The problem statement paragraphs stay as they are. Only the technology names change.

Objectives:
- Build an HTML, CSS and JavaScript front end with registration, login and four lifecycle stages: Plan, Finance, Monitor and Recover.
- Build a Node.js (Express) back end that exposes the lifecycle as secured REST endpoints and validates input.
- Store users, businesses and monthly actuals in MongoDB.
- Implement a Monte Carlo digital twin that reports the chance of a loss-making month and the shocks the business can survive.
- Implement reverse financing: find the largest EMI a business can repay at a chosen risk level and rank loan schemes against it.
- Detect distress early by comparing actual results with the twin, diagnose the cause and recommend recovery options.
- Test and demonstrate the API with Postman.

The rest of the old report (technology table, design, tests, sample numbers, screenshots, references) describes the old Flutter / Python version, so it must be rewritten too.
