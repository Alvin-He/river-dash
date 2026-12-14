/**
 * Pure access decisions shared by the normal frontend and the viewer gateway.
 * These functions do not depend on Vite, Cloudflare, or the Rust backend.
 *
 * The local operator role is a development convenience, not authentication
 * suitable for exposing stand controls to the public internet.
 */
import type { IncomingMessage } from "node:http";
import { ACCESS_ROLE, type AccessRole_t } from "../accessRole.js";

/** Use actual TCP peers, not user-provided X-Forwarded-For addresses. */
export function isLocalPeer(address: string | undefined): boolean {
	if (!address) return false;
	const normalized = address.toLowerCase();
	if (normalized === "::1") return true;
	const ipv4 = normalized.startsWith("::ffff:")
		? normalized.slice(7)
		: normalized;
	const parts = ipv4.split(".");
	return (
		parts.length === 4 &&
		parts[0] === "127" &&
		parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
	);
}

/** Handles role for peer. */
export function roleForPeer(address: string | undefined): AccessRole_t {
	return isLocalPeer(address) ? ACCESS_ROLE.Operator : ACCESS_ROLE.Viewer;
}

/**
 * Tunnel connections also arrive from localhost. Restrict the regular listener
 * to local Host headers for operator access, and downgrade Cloudflare requests
 * regardless of their peer/Host (defense in depth for a misrouted tunnel).
 * The dedicated tunnel listener does not depend on these heuristics at all.
 */
export function roleForRequest(
	req: IncomingMessage,
	viewerOnly = false,
): AccessRole_t {
	if (viewerOnly) return ACCESS_ROLE.Viewer;
	if (!isLocalPeer(req.socket.remoteAddress)) return ACCESS_ROLE.Viewer;
	if (req.headers["cf-ray"] || req.headers["cf-connecting-ip"])
		return ACCESS_ROLE.Viewer;
	const host = (req.headers.host ?? "").toLowerCase();
	if (!/^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d{1,5})?$/.test(host))
		return ACCESS_ROLE.Viewer;
	return ACCESS_ROLE.Operator;
}

/** An explicit allowlist; no forwarding of viewer mutation endpoints. */
export function allowRemoteApiRequest(
	method: string,
	pathname: string,
): boolean {
	if (
		method === "POST" &&
		(pathname === "/api/login" || pathname === "/api/logout")
	) {
		return true;
	}
	if (
		(method === "GET" || method === "HEAD") &&
		(pathname === "/api/configs" || /^\/api\/configs\/[^/]+$/.test(pathname))
	) {
		return true;
	}
	return false;
}
