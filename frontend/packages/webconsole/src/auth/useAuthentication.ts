import { useCallback, useEffect, useState } from "react";
import { ACCESS_ROLE } from "./accessRole";
import {
	authEvents,
	getAccess,
	SESSION_EXPIRED_EVENT,
	signInViewer,
	signOut,
	type Credentials,
} from "./authApi";
import { AUTH_STATUS, type AuthStatus_t } from "./authStatus";

/** Owns the browser access check, sign-in, expiry refresh, and viewer sign-out flow. */
export function useAuthentication() {
	const [status, setStatus] = useState<AuthStatus_t>(AUTH_STATUS.Checking);
	const [notice, setNotice] = useState("");
	const [signingOut, setSigningOut] = useState(false);
	const [signOutError, setSignOutError] = useState("");

	/** Refreshes backend access and records the existing unavailable/session-expired states. */
	const refreshAccess = useCallback(async (expired = false) => {
		try {
			const role = await getAccess();
			setStatus(role ?? AUTH_STATUS.Unauthenticated);
			setNotice(
				role
					? ""
					: expired
						? "Your viewer session expired. Sign in again."
						: "",
			);
		} catch (error) {
			setNotice(
				error instanceof Error
					? error.message
					: "Could not verify console access.",
			);
			setStatus(AUTH_STATUS.Unavailable);
		}
	}, []);

	// Resolve the initial route once and ignore late results after unmount.
	useEffect(() => {
		let active = true;
		getAccess()
			.then((role) => {
				if (!active) return;
				setStatus(role ?? AUTH_STATUS.Unauthenticated);
				setNotice("");
			})
			.catch((error: unknown) => {
				if (!active) return;
				setNotice(
					error instanceof Error
						? error.message
						: "Could not verify console access.",
				);
				setStatus(AUTH_STATUS.Unavailable);
			});
		return () => {
			active = false;
		};
	}, []);

	// Recover from expired protected calls without placing session logic in App.
	useEffect(() => {
		/** Rechecks access after the authenticated fetch wrapper reports expiry. */
		const onExpired = () => {
			setStatus(AUTH_STATUS.Checking);
			void refreshAccess(true);
		};
		authEvents.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
		return () =>
			authEvents.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
	}, [refreshAccess]);

	/** Signs in a viewer and updates the route state after backend verification. */
	async function signIn(credentials: Credentials) {
		await signInViewer(credentials);
		setNotice("");
		setStatus(ACCESS_ROLE.Viewer);
	}

	/** Repeats the access check after the user requests a retry. */
	async function retryAccess() {
		setStatus(AUTH_STATUS.Checking);
		await refreshAccess();
	}

	/** Signs out a viewer and retains an error when the backend revocation fails. */
	async function signOutViewer() {
		if (signingOut || status !== ACCESS_ROLE.Viewer) return;
		setSigningOut(true);
		setSignOutError("");
		try {
			await signOut();
			setStatus(AUTH_STATUS.Unauthenticated);
		} catch (error) {
			setSignOutError(
				error instanceof Error
					? error.message
					: "Sign out failed. Please try again.",
			);
		} finally {
			setSigningOut(false);
		}
	}

	return {
		status,
		notice,
		signingOut,
		signOutError,
		signIn,
		retryAccess,
		signOutViewer,
	};
}
