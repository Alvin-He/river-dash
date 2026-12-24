import { expect, it } from "vitest";
import {
	ADT,
	Group,
	Message,
	U32,
	type Any,
} from "@river-dash/global-data-source/types/types";
import { createPendingCommandSource } from "../../data/commands/pendingCommandTracker";
import { createStatusSource } from "../../data/status/statusSource";
import {
	STREAM_ALIVE_TOPIC,
	COMMAND_ALIVE_TOPIC,
	LOG_TOPIC,
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../protocol/nileTopics";
import { standConnection } from "./statusModel";

function fixture() {
	const topics = new Map<string, { data: Any; timestamp: string }>();
	const listeners = new Set<() => void>();
	const reader = {
		read: (name: string) => topics.get(name),
		subscribe(callback: () => void) {
			listeners.add(callback);
			return () => listeners.delete(callback);
		},
	};
	const status = createStatusSource(reader);
	const pending = createPendingCommandSource(
		(name) => {
			const topic = topics.get(name);
			return topic
				? {
						declaration: topic.data,
						data: topic.data.network_serialize_update(),
						timestamp: topic.timestamp,
					}
				: undefined;
		},
		(callback) => {
			listeners.add(callback);
			return () => listeners.delete(callback);
		},
	);
	function set(name: string, data: Any) {
		topics.set(name, {
			data,
			timestamp: String(Number(topics.get(name)?.timestamp ?? 0) + 1),
		});
		for (const listener of listeners) listener();
	}
	return {
		status,
		pending,
		set,
		connected: () =>
			standConnection(
				status.getSnapshot().streamConnected,
				status.getSnapshot().commandConnected,
			),
		dispose() {
			status.dispose();
			pending.dispose();
		},
	};
}

it("uses the timestamped U32 values for the two connection reports", () => {
	const f = fixture();
	try {
		expect(f.connected()).toBeUndefined();
		f.set(STREAM_ALIVE_TOPIC, U32.from(1)._unsafeUnwrap());
		expect(f.connected()).toBeUndefined();
		f.set(COMMAND_ALIVE_TOPIC, U32.from(1)._unsafeUnwrap());
		expect(f.connected()).toBe(true);
		f.set(COMMAND_ALIVE_TOPIC, U32.from(0)._unsafeUnwrap());
		expect(f.connected()).toBe(false);
	} finally {
		f.dispose();
	}
});

it("reads typed log messages and command/response updates", () => {
	const f = fixture();
	try {
		f.set(LOG_TOPIC, new Message("1µs [ERR] <Stand> Test error\n"));
		expect(f.status.getSnapshot().latestLog?.message).toBe("Test error");

		const command = new ADT().associate(0, "Safe", U32.from(0)._unsafeUnwrap());
		command.set_active(0)._unsafeUnwrap();
		const request = new Group()
			.add_value(new Message("test-id"), "id")
			.add_value(command, "command");
		const response = new Group()
			.add_value(new Message(""), "id")
			.add_value(U32.from(200)._unsafeUnwrap(), "status_code")
			.add_value(new Message("OK"), "message");
		f.set(NILE_COMMAND_TOPIC, request);
		f.set(NILE_COMMAND_RESPONSE_TOPIC, response);
		expect(f.pending.getSnapshot().commands).toEqual([
			{ id: "test-id", label: "Safe" },
		]);
		response.get_value_name("id")!.value = new Message("test-id");
		response.get_value_name("status_code")!.value =
			U32.from(200)._unsafeUnwrap();
		f.set(NILE_COMMAND_RESPONSE_TOPIC, response);
		expect(f.pending.getSnapshot().commands).toEqual([]);
	} finally {
		f.dispose();
	}
});
