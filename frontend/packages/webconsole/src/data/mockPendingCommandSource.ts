import type { CommandActivity, UIController } from "../controller/UIController";
import { VALVES } from "../controller/valves";
import type { PendingSnapshot } from "./pendingCommandTracker";

const modeNames = {
	SAFE: "Safe",
	CHECKOUT: "Checkout",
	OX_FILL: "Oxidizer Fill",
	PRESSURIZATION_FIRE: "Pressurization / Fire",
} as const;

function commandLabel(request: CommandActivity): string {
	switch (request.kind) {
		case "MODE":
			return `Mode: ${modeNames[request.target]}`;
		case "VALVE": {
			const valve = VALVES.find((valve) => valve.id === request.valve);
			const action = request.target === "OPEN" ? "Open" : "Close";
			return `${valve?.label ?? request.valve}: ${action}`;
		}
		case "FIRE":
			return "Fire timing request";
	}
}

/** SENT requests await a response; ACCEPTED requests await only a state report. */
export function createMockPendingCommandSource(
	controller: Pick<UIController, "subscribeToCommandActivity">,
) {
	let snapshot: PendingSnapshot = { available: true, commands: [] };
	const listeners = new Set<() => void>();
	const dispose = controller.subscribeToCommandActivity((activity) => {
		const next = activity
			.filter((request) => request.status === "SENT")
			.map((request) => ({ id: request.id, label: commandLabel(request) }));
		const unchanged = next.length === snapshot.commands.length && next.every((request, index) =>
			request.id === snapshot.commands[index].id && request.label === snapshot.commands[index].label,
		);
		if (unchanged) return;
		snapshot = { available: true, commands: next };
		for (const listener of [...listeners]) listener();
	});
	return {
		getSnapshot: () => snapshot,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => { listeners.delete(listener); };
		},
		dispose,
	};
}
