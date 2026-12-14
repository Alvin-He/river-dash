# Stand simulators

This folder contains browser-side stand simulation implementations used by the
webconsole. `GdtDemoStand.ts` simulates backend-shaped GDT command and report
topics for Demo mode. `MockStand.ts` is the legacy topic-reader simulator used
by isolated controller tests. Neither implementation communicates with stand
hardware.
