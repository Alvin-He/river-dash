import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalDataTable } from "@river-dash/global-data-source";
import { EventTopicUpdate } from "@river-dash/global-data-source/topic/topic";
import {
	ADT,
	Group,
	Message,
	type Any,
} from "@river-dash/global-data-source/types/types";
import {
	NetworkTopicStream,
	TransportNothing,
} from "@river-dash/global-data-source/network_stream";
import { createDemoGdtProvider } from "../../data/gdt/demoGdtProvider";
import { createGdtPendingCommandSource } from "../../data/commands/pendingCommandSource";
import { createGdtStandController } from "../gdtStandController";
import { GdtDemoStand } from "../simulators/GdtDemoStand";
import { publishTopic } from "../../data/gdt/topicAccess";
import { OperatorEventLog } from "../OperatorEventLog";
import { VALVES } from "../topics";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../protocol/nileTopics";
import { GDT_COMMAND_VARIANT } from "../../protocol/gdtStandTopics";

describe("GDT-backed demo stand", () => {
	afterEach(() => vi.useRealTimers());

	it("uses backend topic names and carries simulated commands through GDT reports", () => {
		vi.useFakeTimers();
		const table = new GlobalDataTable(
			new NetworkTopicStream(new TransportNothing()),
		);
		const demo = createDemoGdtProvider(table);
		const events = new OperatorEventLog();
		const controller = createGdtStandController(table, events, "demo");
		const simulator = new GdtDemoStand(table, false);
		const pending = createGdtPendingCommandSource(table);
		try {
			expect(demo.table).toBe(table);
			expect(controller.getReportedMode()).toBe("SAFE");
			expect(controller.getValveStates()).toEqual(
				Object.fromEntries(VALVES.map(({ id }) => [id, "UNKNOWN"])),
			);

			controller.requestMode("CHECKOUT");
			expect(controller.getReportedMode()).toBe("CHECKOUT");
			expect(controller.getCommandActivity()).toEqual([]);

			const id = controller.requestValve("OF", "OPEN");
			expect(pending.getSnapshot()).toMatchObject({
				available: true,
				commands: [{ id, label: "Oxidizer fill: Open" }],
			});
			expect(simulator.getPendingRequests()).toEqual([
				expect.objectContaining({
					id,
					kind: "VALVE",
					valve: "OF",
					target: "OPEN",
				}),
			]);
			expect(controller.getValveStates()?.OF).toBe("UNKNOWN");
			expect(simulator.respondToPending(true)).toMatchObject({
				id,
				accepted: true,
			});
			expect(pending.getSnapshot().commands).toEqual([]);
			expect(controller.getCommandHistory()[0]).toMatchObject({
				id,
				status: "ACCEPTED",
			});
			expect(controller.getValveStates()?.OF).toBe("UNKNOWN");
			simulator.publishAcceptedValveReport();
			expect(controller.getValveStates()?.OF).toBe("OPEN");
			expect(controller.getCommandHistory()[0]).toMatchObject({
				id,
				status: "REPORTED",
			});
		} finally {
			pending.dispose();
			controller.dispose();
			simulator.dispose();
			demo.dispose();
		}
	});

	it("ignores duplicate request IDs while processing typed command updates", () => {
		const table = new GlobalDataTable(
			new NetworkTopicStream(new TransportNothing()),
		);
		const demo = createDemoGdtProvider(table);
		const simulator = new GdtDemoStand(table, false);
		const request = table.get_topic(NILE_COMMAND_TOPIC)._unsafeUnwrap();
		const response = table
			.get_topic(NILE_COMMAND_RESPONSE_TOPIC)
			._unsafeUnwrap();
		let responseCount = 0;
		const countResponse = () => responseCount++;
		response.addEventListener(EventTopicUpdate.TYPE, countResponse);
		try {
			const current = request.get_data_reference() as Group;
			const declaration = current.get_value_name("command")?.value;
			expect(declaration).toBeInstanceOf(ADT);
			const pingCommand = new ADT();
			for (const variant of (declaration as ADT).get_variants())
				pingCommand.associate(
					variant.discriminant,
					variant.name,
					variant.value,
				);
			pingCommand.set_active(GDT_COMMAND_VARIANT.Ping)._unsafeUnwrap();
			const publish = (id: string, command: Any) => {
				publishTopic(
					request,
					new Group()
						.add_value(new Message(id), "id")
						.add_value(command, "command"),
				);
			};
			publish("duplicate-id", pingCommand);
			publish("duplicate-id", pingCommand);
			expect(responseCount).toBe(1);
			publish("next-id", pingCommand);
			expect(responseCount).toBe(2);
			expect(simulator.getPendingRequests()).toHaveLength(0);
		} finally {
			response.removeEventListener(EventTopicUpdate.TYPE, countResponse);
			simulator.dispose();
			demo.dispose();
			table.dispose();
		}
	});
});
