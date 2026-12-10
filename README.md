# River Dash

This is River Dash, a live test and engineering dashboard.

River Dash is currently under active development, checkout [CONTRIBUTING.md](./CONTRIBUTING.md) to get started!

Dashboard module integration, geometry registration, and styling responsibilities
are documented in
[MODULE_DEVELOPER_GUIDE.md](./MODULE_DEVELOPER_GUIDE.md).

## Using River Dash & Deployment

0. Ensure you are on a Linux/*unix like system or WSL2. Otherwise you might
not be able to compile and run River Dash. Ensure NodeJS >= 22 and Rust with
Cargo available 

1. Git clone this repository 
```bash
    git clone https://github.com/Alvin-He/river-dash.git
```
or the dev branch if you want the most up to date code.
```bash
    git clone https://github.com/Alvin-He/river-dash.git -b dev
```

2. Go to the repository root and run River Dash
```bash
cd ./river-dash
./run
```

3. If running the live dashboard, on the test stand machine (Raspberry Pi).
Or your local machine if simulating a test stand. Git clone NILE Stand: 
```bash
    git clone https://github.com/cpspacesystems/nile-stand
```

And follow the instructions at [NILE Stand](https://github.com/cpspacesystems/nile-stand) to run NILE Stand.

If running NILE Stand as a simulation, here is a quick command to do so from 
NILE Stand's repository root:
```bash
    cargo +nightly run -F sim
```

4. Finally, open [http://localhost:5173/](http://localhost:5173/) to access 
your newly started dashboard. If accessing over the network, set up proxying 
or firewall rules to allow bi-direction communication on a public IP with
port `5173`. Then go to that address to view the dashboard over the network.

5. Follow instructions on the web UI to proceed. To connect to the a NILE
Stand. Use `127.0.0.1:8369` as the telemetry stream and `127.0.0.1:8370` to
connect to the command stream. Unless otherwise specially configured or 
connecting to remote streams.

To create a new user, go to the Settings Panel (opened by clicking the triple
bar icon on the status bar or `Shift-M`). Then scroll all the way to the 
bottom to viewer management. There you can configure users for people 
remotely access the dashboard. 

## Testing

From the repository root, install frontend dependencies and the Playwright browser, then run the workspace unit and system tests:

```sh
cd frontend
npm install
npx playwright install chromium
npm test
# Browser UI tests are separate: npm run test:ui -w @river-dash/webconsole

# backend tests
cd ../backend
cargo test
```

Run controller-only tests with `npm run test:controller -w @river-dash/webconsole`, or browser UI tests with `npm run test:ui -w @river-dash/webconsole` (from `frontend`). The tests use a local simulated stand only; **no hardware commands are sent**.

See [DATA_SOURCES.md](./DATA_SOURCES.md) for the experimental GDT data provider.
See [TESTING.md](./TESTING.md) for detailed setup, coverage, limitations, and the documented **Red–Green–Refactor** workflow for the valve-state snapshot isolation fix.
