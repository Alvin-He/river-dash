# Stand simulators

`GdtDemoStand.ts` is the single browser-side Demo simulator. It consumes
backend-shaped GDT commands and publishes simulated responses and reports; it
does not communicate with stand hardware. Shared simulator types live in
`standSimulator.ts`. The in-memory `MockTopicStore` is a test-only controller
port fake in `../testing/MockTopicStore.ts`; it does not simulate command
acceptance or stand reports.

The backend-shaped command declaration currently exposes SAFE, Fire, valve,
and Ping variants. Ordinary mode selection remains a reported-mode update in
the controller path; the simulator validates every decoded mode request against
the latest reports, while SAFE retains its unconditional advisory exception.
