/** A request whose terminal response has not been observed. */
export interface PendingCommand {
	readonly id: string;
	readonly label: string;
}

export const COMMAND_TOPIC = "nile_stand_command";
export const RESPONSE_TOPIC = "nile_stand_command_response";

// nile_commands.rs registers variant 2 for both pressure valves and omits
// variant 6 from the wire declaration. Variant 2 has no reliable valve label.
const commandNames: Readonly<Record<number, string>> = {
	0: "Safe",
	1: "Fire",
	2: "Valve request (ambiguous variant 2)",
	3: "Fuel run",
	4: "Fuel vent",
	5: "Oxidizer fill",
	6: "Oxidizer pressure",
	7: "Oxidizer run",
	8: "Oxidizer vent",
};

function field(value: unknown, key: string): unknown {
	return value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
}

function commandId(value: unknown): string | undefined {
	const id = field(value, "str");
	return typeof id === "string" && id.trim() !== "" ? id : undefined;
}

/** Wire Group: [{str: id}, {variant: discriminant, value: payload}]. */
export function parseCommandRequest(data: unknown): PendingCommand | undefined {
	if (!Array.isArray(data) || data.length !== 2) return undefined;
	const id = commandId(data[0]);
	const variant = field(data[1], "variant");
	if (!id || typeof variant !== "number" || !Number.isInteger(variant)) return undefined;
	const name = commandNames[variant] ?? `Command variant ${variant}`;
	const action = field(field(data[1], "value"), "variant");
	const label = variant >= 2 && variant <= 8 && (action === 0 || action === 1)
		? `${name}: ${action === 0 ? "Open" : "Close"}` : name;
	return { id, label };
}

/** Wire Group: [{str: id}, {int: status_code}, {str: message}].
 * Only HTTP-style terminal responses (200–599) resolve a request.
 */
export function terminalResponseId(data: unknown): string | undefined {
	if (!Array.isArray(data) || data.length !== 3) return undefined;
	const id = commandId(data[0]);
	const code = field(data[1], "int");
	if (!id || typeof code !== "number" || !Number.isInteger(code)) return undefined;
	if (code < 200 || code > 599 || typeof field(data[2], "str") !== "string") {
		return undefined;
	}
	return id;
}

interface TopicState {
	readonly info: { readonly type: string; readonly mode: string };
	readonly sample?: { readonly data: unknown };
}

export interface PendingSnapshot {
	readonly available: boolean;
	readonly commands: readonly PendingCommand[];
}

/** Session-scoped request/response observation using an injected topic reader. */
export function createPendingCommandSource(
	readTopic: (name: string) => TopicState | undefined,
	subscribeToTopics: (refresh: () => void) => () => void,
) {
	const pending = new Map<string, PendingCommand>();
	// Replication can echo duplicate requests, including after a response.
	// IDs must be unique within a session. Retain terminal IDs for that session.
	const completed = new Set<string>();
	let requestSample: TopicState["sample"];
	let responseSample: TopicState["sample"];
	let snapshot: PendingSnapshot = { available: false, commands: [] };
	const listeners = new Set<() => void>();

	function refresh() {
		const request = readTopic(COMMAND_TOPIC);
		const response = readTopic(RESPONSE_TOPIC);
		const requestTopic = request?.info.type === "Group" && request.info.mode === "RW"
			? request : undefined;
		const responseTopic = response?.info.type === "Group" && response.info.mode === "R"
			? response : undefined;
		const available = requestTopic !== undefined && responseTopic !== undefined;
		let changed = available !== snapshot.available;
		if (requestTopic?.sample !== requestSample) {
			requestSample = requestTopic?.sample;
			const command = parseCommandRequest(requestSample?.data);
			if (command && !completed.has(command.id) && !pending.has(command.id)) {
				pending.set(command.id, command);
				changed = true;
			}
		}
		if (responseTopic?.sample !== responseSample) {
			responseSample = responseTopic?.sample;
			const id = terminalResponseId(responseSample?.data);
			if (id !== undefined) {
				completed.add(id);
				if (pending.delete(id)) changed = true;
			}
		}
		if (changed) {
			snapshot = { available, commands: [...pending.values()] };
			for (const listener of listeners) listener();
		}
	}

	// Listen for the entire source lifetime, not just while a view is mounted.
	const unsubscribe = subscribeToTopics(refresh);
	refresh();
	return {
		getSnapshot: () => snapshot,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => { listeners.delete(listener); };
		},
		dispose: unsubscribe,
	};
}
