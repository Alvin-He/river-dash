# Handoff validation — November 9, 2026

- DE-Nile source base: 6a61ac3, with local handoff changes not yet committed.
- Frontend and viewer tests: 85 passing (29 frontend, 56 viewer).
- Repository build and lint pass. Existing frontend chunk-size warning remains.
- Installed this exact tarball in a separate React 19.2 app: TypeScript and production build pass.
- DiagramPanel.tsx type-checks with the installed tarball and current GDT declarations.
- Browser: 10 symbols, 9 correctly attached pipes, original positions, pan/zoom and smaller-panel fitting checked.
- Simulated live pressure/valve values, stale after silence, and recovery verified; saved coordinates stay unchanged.
- No browser errors or warnings in the original demo or installed package preview.
- Current GDT compatibility harness passes with local fake publishers and no network traffic.
- Not tested: actual RiverDash host registration, live WebSocket delivery, or final telemetry meanings.
- Tanks are neutral in the packaged sample, not fake live fill states.

SHA-256 of de-nile-pid-viewer-0.1.1.tgz:
b43bd3577dfc23a0c54925b9c9095e771371b7d55f9754f64a616fa15e4e2ea7

## RiverDash host update — December 1, 2026

The November 9 handoff results above refer to the packaged DE-Nile viewer,
including its five-second Stale behavior; those historical results have not
been retested or altered. The RiverDash host now wraps the viewer telemetry
source to suppress unsupported fixed-timeout warnings and label readings as
freshness unconfirmed. A focused unit regression checks value preservation,
invalid/unavailable reporting, and subscription cleanup. Live transport and
browser integration are still unverified.

## Shared dashboard data adapter

The host now resolves P&ID bindings through the dashboard data provider instead
of opening viewer-owned GDT handles. The bundled sample has no telemetry
bindings. Focused tests cover exact channel IDs, missing and historical readings,
ambiguous valve labels, and cleanup; NILE provider tests cover connection loss
and recovery. The earlier package preview results remain historical. Browser
layout, deployed equipment mapping and live stand tests remain outstanding.
