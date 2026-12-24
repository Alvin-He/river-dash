import { useEffect, useState } from "react";
import { DashboardPage } from "./pages/DashboardPage/DashboardPage";
import {
	createStandProvider,
	type StandProvider,
} from "./controller/standProvider";
import { DASHBOARD_PROVIDER_KIND } from "./contracts/dashboardProvider";
import "./App.css";

function App() {
	const [kind, setKind] = useState<"live" | "demo">("live");
	const [provider, setProvider] = useState<StandProvider | null>(null);
	useEffect(() => {
		const next = createStandProvider({ kind });
		// This effect owns an external provider lifecycle; publish the acquired handle to render it.
		// eslint-disable-next-line react-hooks/set-state-in-effect
		setProvider(next);
		return () => next.dispose();
	}, [kind]);
	return provider ? (
		<DashboardPage
			provider={provider}
			onOpenConnection={() =>
				setKind((current) =>
					current === DASHBOARD_PROVIDER_KIND.Live
						? DASHBOARD_PROVIDER_KIND.Demo
						: DASHBOARD_PROVIDER_KIND.Live,
				)
			}
		/>
	) : null;
}

export default App;
