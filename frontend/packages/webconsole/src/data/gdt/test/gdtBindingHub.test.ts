import { afterEach, describe, expect, test, vi } from "vitest";
import { GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import {
	NetworkTopicStream,
	TransportNothing,
} from "@river-dash/global-data-source/network_stream";
import {
	DataTypes,
	TopicOpenMode,
} from "@river-dash/global-data-source/literals";
import type { GdtTopicState } from "@river-dash/global-data-source/topic_subscription";
import { F32, Record } from "@river-dash/global-data-source/types";
import { Temporal } from "temporal-polyfill";
import { GDT_VALUE_STATUS } from "../../../config/gdtEnums";
import { createGdtBindingHub } from "../gdtBindingHub";
import { schemaFromDeclaration, type GdtTopicBinding } from "../gdtBinding";

afterEach(() => {
	vi.restoreAllMocks();
});

describe("GDT binding hub", () => {
	test("shares one topic subscription and resolves all selected fields per update", () => {
		const table = createTable();
		const sourceListeners = new Map<string, (state: GdtTopicState) => void>();
		const stopSource = vi.fn();
		const subscribeSource = vi.fn(
			(name: string, onChange: (state: GdtTopicState) => void) => {
				sourceListeners.set(name, onChange);
				onChange({ status: "missing" });
				return () => {
					stopSource();
					sourceListeners.delete(name);
				};
			},
		);
		const hub = createGdtBindingHub(table, subscribeSource);
		const declaration = new Record()
			.add_value(F32.from(0)._unsafeUnwrap(), "Pressure", DataTypes.F32)
			.add_value(F32.from(0)._unsafeUnwrap(), "Temperature", DataTypes.F32);
		const value = new Record()
			.add_value(F32.from(101.25)._unsafeUnwrap(), "Pressure", DataTypes.F32)
			.add_value(F32.from(293.5)._unsafeUnwrap(), "Temperature", DataTypes.F32);
		const info = {
			name: "sensors",
			mode: TopicOpenMode.Read,
			type: DataTypes.Record,
			declaration,
		};
		const bindings: GdtTopicBinding[] = [
			{
				topicName: info.name,
				fieldPath: [{ kind: "field", index: 0 }],
				manualSchema: schemaFromDeclaration(declaration),
				unit: "kPa",
			},
			{
				topicName: info.name,
				fieldPath: [{ kind: "field", index: 1 }],
				manualSchema: schemaFromDeclaration(declaration),
				unit: "K",
			},
		];
		const first = vi.fn();
		const second = vi.fn();
		const rawTopic = vi.fn();
		let stopLate = () => {};
		const stopFirst = hub.subscribeBinding(bindings[0], first);
		const stopSecond = hub.subscribeBinding(bindings[1], second);
		const stopRaw = hub.subscribeTopic(info.name, rawTopic);

		try {
			expect(subscribeSource).toHaveBeenCalledTimes(1);
			const receivedAtMs = 1_700_000_000_123;
			vi.spyOn(Date, "now").mockReturnValue(receivedAtMs);
			const state: GdtTopicState = {
				status: "ready",
				info,
				data: value,
				timestamp: Temporal.Instant.fromEpochMilliseconds(1234),
			};
			sourceListeners.get(info.name)?.(state);

			expect(first.mock.lastCall).toMatchObject([
				state,
				{ status: GDT_VALUE_STATUS.Ready, field: { value: 101.25 } },
				receivedAtMs,
			]);
			expect(second.mock.lastCall).toMatchObject([
				state,
				{ status: GDT_VALUE_STATUS.Ready, field: { value: 293.5 } },
				receivedAtMs,
			]);
			expect(rawTopic).toHaveBeenLastCalledWith(state, receivedAtMs);
			const lateBinding = vi.fn();
			stopLate = hub.subscribeBinding(bindings[0], lateBinding);
			expect(lateBinding.mock.lastCall).toMatchObject([
				state,
				{ status: GDT_VALUE_STATUS.Ready, field: { value: 101.25 } },
				receivedAtMs,
			]);
			expect(subscribeSource).toHaveBeenCalledTimes(1);

			stopFirst();
			stopSecond();
			expect(stopSource).not.toHaveBeenCalled();
			stopLate();
			stopRaw();
			expect(stopSource).toHaveBeenCalledOnce();
			expect(sourceListeners.has(info.name)).toBe(false);
		} finally {
			stopFirst();
			stopSecond();
			stopLate();
			stopRaw();
			table.dispose();
		}
	});

	test("passes lifecycle states through and restarts after the last subscriber leaves", () => {
		const table = createTable();
		const sourceListeners = new Map<string, (state: GdtTopicState) => void>();
		const subscribeSource = vi.fn(
			(name: string, onChange: (state: GdtTopicState) => void) => {
				sourceListeners.set(name, onChange);
				onChange({ status: "missing" });
				return () => sourceListeners.delete(name);
			},
		);
		const hub = createGdtBindingHub(table, subscribeSource);
		const states: string[] = [];
		const stop = hub.subscribeTopic("late-topic", (state) => {
			states.push(state.status);
		});

		try {
			const declaration = F32.from(0)._unsafeUnwrap();
			const info = {
				name: "late-topic",
				mode: TopicOpenMode.Read,
				type: DataTypes.F32,
				declaration,
			};
			sourceListeners.get(info.name)?.({ status: "declared", info });
			sourceListeners.get(info.name)?.({ status: "disconnected", info });
			sourceListeners.get(info.name)?.({
				status: "ready",
				info,
				data: declaration,
				timestamp: Temporal.Now.instant(),
			});
			expect(states).toEqual(["missing", "declared", "disconnected", "ready"]);
			stop();
			const stopAgain = hub.subscribeTopic("late-topic", () => {});
			expect(subscribeSource).toHaveBeenCalledTimes(2);
			stopAgain();
		} finally {
			stop();
			table.dispose();
		}
	});
});

/** Creates an isolated GDT table for subscription-registry tests. */
function createTable(): GlobalDataTable<Transport> {
	return new GlobalDataTable(
		new NetworkTopicStream<Transport>(new TransportNothing()),
	);
}
