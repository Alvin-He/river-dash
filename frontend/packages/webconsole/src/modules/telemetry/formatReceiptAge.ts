/** Formats local receipt age without implying sensor health or clock sync. */
export function formatReceiptAge(
	receivedAtMs: number | undefined,
	nowMs: number,
): string {
	if (receivedAtMs === undefined || !Number.isFinite(receivedAtMs)) return "—";
	const seconds = Math.max(0, Math.floor((nowMs - receivedAtMs) / 1000));
	return `${seconds}s`;
}
