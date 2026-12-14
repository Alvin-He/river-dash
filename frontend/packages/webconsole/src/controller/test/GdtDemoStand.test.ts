import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalDataTable } from "@river-dash/global-data-source";
import {
	DataTypes,
	TopicOpenMode,
} from "@river-dash/global-data-source/literals";
import { EventTopicUpdate } from "@river-dash/global-data-source/topic";
import {
	ADT,
	Enum,
	Group,
	Message,
	type Any,
} from "@river-dash/global-data-source/types";
import {
	NetworkTopicStream,
	TransportNothing,
} from "@river-dash/global-data-source/network_stream";
import { createDemoGdtProvider } from "../../data/gdt/demoGdtProvider";
import { createGdtPendingCommandSource } from "../../data/commands/pendingCommandSource";
import { createGdtStandController } from "../gdtStandController";
import { GdtDemoStand } from "../simulators/GdtDemoStand";
import { OperatorEventLog } from "../OperatorEventLog";
import { VALVES } from "../topics";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../protocol/nileTopics";
import {
	GDT_VALVE_COMMAND_VARIANT,
	GDT_VALVE_REPORTS,
} from "../../protocol/gdtStandTopics";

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

	it("ignores duplicate request IDs and responds once to an unknown variant", () => {
		const table = new GlobalDataTable(
			new NetworkTopicStream(new TransportNothing()),
		);
		const demo = createDemoGdtProvider(table);
		const simulator = new GdtDemoStand(table, false);
		const request = table
			.get_topic(NILE_COMMAND_TOPIC, TopicOpenMode.ReadWrite)
			._unsafeUnwrap();
		const response = table
			.get_topic(NILE_COMMAND_RESPONSE_TOPIC, TopicOpenMode.Read)
			._unsafeUnwrap();
		let responseCount = 0;
		const countResponse = () => responseCount++;
		response.addEventListener(EventTopicUpdate.TYPE, countResponse);
		try {
			const action = new Enum();
			action.associate(0, "Open");
			action.associate(1, "Closed");
			action.set_active(0)._unsafeUnwrap();
			const valveCommand = new ADT();
			valveCommand.associate(
				GDT_VALVE_COMMAND_VARIANT.OF,
				GDT_VALVE_REPORTS.OF,
				action,
				DataTypes.Enum,
			);
			valveCommand.set_active(GDT_VALVE_COMMAND_VARIANT.OF)._unsafeUnwrap();
			const publish = (command: Any) =>
				request.write_data(
					new Group()
						.add_value(new Message("duplicate-id"), "id", DataTypes.Message)
						.add_value(command, "command", DataTypes.ADT),
				);
			publish(valveCommand);
			publish(valveCommand);
			expect(simulator.getPendingRequests()).toHaveLength(1);

			const unknownCommand = new ADT();
			unknownCommand.associate(
				99,
				"Unknown",
				new Message("bad"),
				DataTypes.Message,
			);
			unknownCommand.set_active(99)._unsafeUnwrap();
			request.write_data(
				new Group()
					.add_value(new Message("unknown-id"), "id", DataTypes.Message)
					.add_value(unknownCommand, "command", DataTypes.ADT),
			);
			expect(responseCount).toBe(1);
			request.write_data(
				new Group().add_value(
					new Message("malformed-id"),
					"id",
					DataTypes.Message,
				),
			);
			expect(responseCount).toBe(2);
			expect(simulator.getPendingRequests()).toHaveLength(1);
		} finally {
			response.removeEventListener(EventTopicUpdate.TYPE, countResponse);
			simulator.dispose();
			demo.dispose();
			table.dispose();
		}
	});
});
