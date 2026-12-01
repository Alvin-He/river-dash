import { createDemoDataSource } from "./demoDataSource";
import type { DashboardDataSource } from "./types";

// Composition root: replace this provider with an authorized read-only adapter
// when the live channel mapping is agreed. Never fall back to demo on failure.
export const dashboardDataSource: DashboardDataSource = createDemoDataSource();
