import { AuthenticatedConsole } from "./auth/AuthenticatedConsole";
import { AUTH_STATUS } from "./auth/authStatus";
import { useAuthentication } from "./auth/useAuthentication";
import { LoginPage } from "./pages/LoginPage/LoginPage";
import "./App.css";

/** Routes to the view selected by the authentication state. */
function App() {
	const authentication = useAuthentication();

	if (authentication.status === AUTH_STATUS.Checking)
		return (
			<main className="auth-checking" role="status">
				Checking dashboard access…
			</main>
		);
	if (authentication.status === AUTH_STATUS.Unavailable)
		return (
			<main className="auth-unavailable">
				<section className="auth-unavailable-panel" role="alert">
					<h1>Cannot verify dashboard access</h1>
					<p>{authentication.notice}</p>
					<button type="button" onClick={authentication.retryAccess}>
						Retry connection
					</button>
				</section>
			</main>
		);
	if (authentication.status === AUTH_STATUS.Unauthenticated)
		return (
			<LoginPage
				onSignIn={authentication.signIn}
				notice={authentication.notice}
			/>
		);
	return (
		<AuthenticatedConsole
			key={authentication.status}
			role={authentication.status}
			onSignOut={authentication.signOutViewer}
			signingOut={authentication.signingOut}
			signOutError={authentication.signOutError}
		/>
	);
}

export default App;
