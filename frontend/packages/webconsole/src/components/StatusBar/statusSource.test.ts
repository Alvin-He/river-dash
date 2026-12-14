import { expect, it } from "vitest";
import { err, ok, type Result } from "neverthrow";
import {
	GlobalDataTable,
	REMOTE_TOPIC_CHANGED,
	REMOTE_STREAM_DISCONNECTED,
} from "@river-dash/global-data-source";
import {
	NetworkTopicStream,
	type Transport,
} from "@river-dash/global-data-source/network_stream";
import {
	NILE_COMMAND_TOPIC,
	NILE_COMMAND_RESPONSE_TOPIC,
} from "../../config/nileTopics";
import { createPendingCommandSource } from "../../data/commands/pendingCommandTracker";
import { createStatusSource } from "../../data/status/statusSource";
import {
	STREAM_ALIVE_TOPIC,
	COMMAND_ALIVE_TOPIC,
} from "../../protocol/connectionReports";
import { LOG_TOPIC } from "../../data/connections/standConnectionTopics";
import { standConnection } from "./statusModel";

/** Delivers backend-format frames through the real GDT decoder without hardware. */
class FixtureTransport implements Transport {
	private receive: ((result: Result<string[], string>) => void) | undefined;
	private queue: Result<string[], string>[] = [];
	writes = 0;
	async send_data() {
		this.writes++;
		return ok();
	}
	receive_data(): Promise<Result<string[], string>> {
		const next = this.queue.shift();
		if (next) return Promise.resolve(next);
		return new Promise((resolve) => {
			this.receive = resolve;
		});
	}
	private deliver(result: Result<string[], string>) {
		if (!this.receive) {
			this.queue.push(result);
			return;
		}
		const resolve = this.receive;
		this.receive = undefined;
		resolve(result);
	}
	push(message: object) {
		this.deliver(ok([JSON.stringify(message)]));
	}
	disconnect() {
		this.deliver(err("WebSocket disconnected"));
	}
}

function fixture() {
	const transport = new FixtureTransport();
	const stream = new NetworkTopicStream(transport);
	const table = new GlobalDataTable(stream);
	const read = (name: string) => table.get_remote_topic(name);
	function subscribe(refresh: () => void, disconnect?: () => void) {
		table.addEventListener(REMOTE_TOPIC_CHANGED, refresh);
		if (disconnect)
			table.addEventListener(REMOTE_STREAM_DISCONNECTED, disconnect);
		return () => {
			table.removeEventListener(REMOTE_TOPIC_CHANGED, refresh);
			if (disconnect)
				table.removeEventListener(REMOTE_STREAM_DISCONNECTED, disconnect);
		};
	}
	const status = createStatusSource({ read, subscribe });
	const pending = createPendingCommandSource(read, subscribe);
	let ts = 0n;
	return {
		status,
		pending,
		transport,
		declare(name: string, type: string, mode = "R", declaration: object = {}) {
			transport.push({
				name,
				type: "D",
				data: { name, mode, type, declaration },
			});
		},
		update(name: string, data: object) {
			transport.push({ name, type: "U", data: { data, ts: String(++ts) } });
		},
		connected() {
			const { streamConnected, commandConnected } = status.getSnapshot();
			return standConnection(streamConnected, commandConnected);
		},
		settle: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
		dispose() {
			status.dispose();
			pending.dispose();
			stream.stop();
			transport.disconnect();
		},
	};
}

it("uses the backend's two U32 connection reports, not declaration defaults or receipt age", async () => {
	const f = fixture();
	try {
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.declare(COMMAND_ALIVE_TOPIC, "U32");
		await f.settle();
		expect(f.connected()).toBeUndefined();
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		await f.settle();
		expect(f.connected()).toBeUndefined();
		f.update(COMMAND_ALIVE_TOPIC, { int: 1 });
		await f.settle();
		expect(f.connected()).toBe(true);
		f.update(COMMAND_ALIVE_TOPIC, { int: 0 });
		await f.settle();
		expect(f.connected()).toBe(false);
		f.update(COMMAND_ALIVE_TOPIC, { int: 2 });
		await f.settle();
		expect(f.connected()).toBeUndefined();
		f.declare(COMMAND_ALIVE_TOPIC, "U32", "RW");
		f.update(COMMAND_ALIVE_TOPIC, { int: 1 });
		await f.settle();
		expect(f.connected()).toBeUndefined();
		expect(f.transport.writes).toBe(0);
	} finally {
		f.dispose();
	}
});

it("clears connection reports on transport loss and preserves the latest qualifying log", async () => {
	const f = fixture();
	try {
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.declare(COMMAND_ALIVE_TOPIC, "U32");
		f.declare(LOG_TOPIC, "Message", "RWM");
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		f.update(COMMAND_ALIVE_TOPIC, { int: 1 });
		f.update(LOG_TOPIC, { str: "1\u00b5s [ERR] <Stand> Test error\n" });
		await f.settle();
		expect(f.connected()).toBe(true);
		expect(f.status.getSnapshot().latestLog?.message).toBe("Test error");
		f.transport.disconnect();
		await f.settle();
		expect(f.connected()).toBeUndefined();
		f.update(LOG_TOPIC, { str: "2\u00b5s [INF] <Stand> Routine message\n" });
		await f.settle();
		expect(f.connected()).toBeUndefined();
		expect(f.status.getSnapshot().latestLog?.message).toBe("Test error");
		f.declare(STREAM_ALIVE_TOPIC, "U32");
		f.declare(COMMAND_ALIVE_TOPIC, "U32");
		f.update(STREAM_ALIVE_TOPIC, { int: 1 });
		f.update(COMMAND_ALIVE_TOPIC, { int: 1 });
		f.declare(LOG_TOPIC, "Message", "RWM");
		f.update(LOG_TOPIC, { str: "3\u00b5s [CRT] <Stand> Test critical\n" });
		await f.settle();
		expect(f.connected()).toBe(true);
		expect(f.status.getSnapshot().latestLog?.severity).toBe("CRITICAL");
	} finally {
		f.dispose();
	}
});

it("correlates command and response frames using the existing Group/ADT schema", async () => {
	const f = fixture();
	try {
		f.declare(NILE_COMMAND_TOPIC, "Group", "RW", [
			{ name: "id", type: "Message", value: {} },
			{
				name: "command",
				type: "ADT",
				value: { variants: [[0, { name: "Safe", type: "U32", value: {} }]] },
			},
		]);
		f.declare(NILE_COMMAND_RESPONSE_TOPIC, "Group", "R", [
			{ name: "id", type: "Message", value: {} },
			{ name: "status_code", type: "U32", value: {} },
			{ name: "message", type: "Message", value: {} },
		]);
		f.update(NILE_COMMAND_TOPIC, [
			{ str: "test-id" },
			{ variant: 0, value: { int: 0 } },
		]);
		await f.settle();
		expect(f.pending.getSnapshot().commands).toEqual([
			{ id: "test-id", label: "Safe" },
		]);
		f.update(NILE_COMMAND_RESPONSE_TOPIC, [
			{ str: "test-id" },
			{ int: 502 },
			{ str: "Test failure" },
		]);
		await f.settle();
		expect(f.pending.getSnapshot().commands).toEqual([]);
		expect(f.transport.writes).toBe(0);
	} finally {
		f.dispose();
	}
});
