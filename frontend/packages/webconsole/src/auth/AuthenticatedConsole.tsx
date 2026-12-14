import { useEffect, useState } from "react";
import { ACCESS_ROLE, type AccessRole_t } from "./accessRole";
import {
	createStandProvider,
	type StandProvider,
} from "../controller/standProvider";
import {
	consumeProviderAfterReload,
	requestProviderAfterReload,
	resolveStartupProvider,
} from "../data/providers/providerReload";
import {
	DASHBOARD_PROVIDER_KIND,
	type DashboardProviderKind_t,
} from "../contracts/dashboardProvider";
import { statusSource } from "../data/status/statusSource";
import { StandConnectionPage } from "../pages/StandConnectionPage/StandConnectionPage";
import { DashboardPage } from "../pages/DashboardPage/DashboardPage";

/** Saves a provider choice, preserves the stream query, and starts a clean session. */
function reloadIntoProvider(kind: DashboardProviderKind_t) {
	requestProviderAfterReload(kind);
	const url = new URL(window.location.href);
	if (kind === DASHBOARD_PROVIDER_KIND.Demo)
		url.searchParams.set("experimentalStream", "0");
	else url.searchParams.delete("experimentalStream");
	window.history.replaceState(
		null,
		"",
		`${url.pathname}${url.search}${url.hash}`,
	);
	window.location.reload();
}

/** Owns provider startup and disposal for one authenticated role. */
export function AuthenticatedConsole({
	role,
	onSignOut,
	signingOut,
	signOutError,
}: {
	role: AccessRole_t;
	onSignOut: () => void;
	signingOut: boolean;
	signOutError: string;
}) {
	const [startup, setStartup] = useState<{
		provider?: StandProvider;
		error?: string;
	}>();

	/** Reloads the current console after the operator selects another entry route. */
	function reloadPage() {
		window.location.reload();
	}

	/** Selects the live provider and starts a new page session. */
	function openLiveDashboard() {
		reloadIntoProvider(DASHBOARD_PROVIDER_KIND.Live);
	}

	/** Selects the demo provider and starts a new page session. */
	function openDemoDashboard() {
		reloadIntoProvider(DASHBOARD_PROVIDER_KIND.Demo);
	}

	/** Starts the currently selected provider after the role is resolved. */
	useEffect(() => {
		let provider: StandProvider | undefined;
		// Defer consuming the one-time selection until StrictMode's effect replay is complete.
		const timer = window.setTimeout(() => {
			try {
				const selection = resolveStartupProvider(
					role,
					consumeProviderAfterReload(),
				);
				if (selection) {
					provider = createStandProvider(selection);
					if (selection.kind === DASHBOARD_PROVIDER_KIND.Demo) {
						// The running demo uses an offline transport; a later reload opens live setup.
						const url = new URL(window.location.href);
						url.searchParams.delete("experimentalStream");
						window.history.replaceState(
							null,
							"",
							`${url.pathname}${url.search}${url.hash}`,
						);
					}
				}
				setStartup({ provider });
			} catch (error) {
				setStartup({
					error:
						error instanceof Error
							? error.message
							: "Could not initialize the dashboard.",
				});
			}
		}, 0);
		return () => {
			window.clearTimeout(timer);
			provider?.dispose();
		};
	}, [role]);

	if (!startup)
		return (
			<main className="auth-checking" role="status">
				Opening dashboard…
			</main>
		);
	if (startup.error)
		return (
			<main className="auth-unavailable">
				<section className="auth-unavailable-panel" role="alert">
					<h1>Cannot open dashboard</h1>
					<p>{startup.error}</p>
					<button type="button" onClick={reloadPage}>
						Retry
					</button>
				</section>
			</main>
		);
	if (startup.provider)
		return (
			<DashboardPage
				provider={startup.provider}
				onSignOut={onSignOut}
				onOpenConnection={reloadPage}
				signingOut={signingOut}
				signOutError={signOutError}
			/>
		);
	if (role === ACCESS_ROLE.Operator)
		return (
			<StandConnectionPage
				source={statusSource}
				onOpenDashboard={openLiveDashboard}
				onOpenDemo={openDemoDashboard}
			/>
		);
	return (
		<main className="auth-unavailable" role="alert">
			Viewer dashboard is unavailable.
		</main>
	);
}
