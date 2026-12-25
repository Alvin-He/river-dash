import { useEffect, useState } from "react";
import { DashboardPage } from "./pages/DashboardPage/DashboardPage";
import {
	createStandProvider,
	type StandProvider,
} from "./controller/standProvider";
import { DASHBOARD_PROVIDER_KIND } from "./contracts/dashboardProvider";
import type { DashboardProviderKind_t } from "./contracts/dashboardProvider";
import { statusSource } from "./data/status/statusSource";
import { StandConnectionPage } from "./pages/StandConnectionPage/StandConnectionPage";
import "./App.css";

function App() {
	const [kind, setKind] = useState<DashboardProviderKind_t>(
		DASHBOARD_PROVIDER_KIND.Live,
	);
	const [dashboardOpen, setDashboardOpen] = useState(false);
	const [provider, setProvider] = useState<StandProvider | null>(null);
	useEffect(() => {
		const next = createStandProvider({ kind });
		// This effect owns an external provider lifecycle; publish the acquired handle to render it.
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setProvider(next);
		return () => next.dispose();
	}, [kind]);
	const selectProvider = (nextKind: DashboardProviderKind_t) => {
		if (nextKind !== kind) setProvider(null);
		setKind(nextKind);
		setDashboardOpen(true);
	};
	const openConnectionPage = () => {
		if (kind !== DASHBOARD_PROVIDER_KIND.Live) setProvider(null);
		setKind(DASHBOARD_PROVIDER_KIND.Live);
		setDashboardOpen(false);
	};
	if (!dashboardOpen)
		return (
			<StandConnectionPage
				source={statusSource}
				onOpenDashboard={() => selectProvider(DASHBOARD_PROVIDER_KIND.Live)}
				onOpenDemo={() => selectProvider(DASHBOARD_PROVIDER_KIND.Demo)}
			/>
		);
	return provider && provider.kind === kind ? (
		<DashboardPage
			provider={provider}
			onOpenConnection={openConnectionPage}
		/>
	) : null;
}

export default App;
