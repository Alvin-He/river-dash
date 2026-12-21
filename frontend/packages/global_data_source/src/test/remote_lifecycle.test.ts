import { expect, test } from "vitest";
import { err, ok, type Result } from "neverthrow";
import { GlobalDataTable, Errors } from "../global_data_table.ts";
import { NetworkTopicStream, type Transport } from "../network_stream.ts";
import { TopicOpenMode, DataTypes } from "../literals.ts";
import { F32 } from "../types/types.ts";
import {
	subscribeToGdtTopic,
	subscribeToGdtTopicCatalog,
} from "../topic_subscription.ts";

class FixtureTransport implements Transport {
	private pending: ((result: Result<string[], string>) => void) | undefined;
	private queue: Result<string[], string>[] = [];
	writes = 0;
	send_data() {
		this.writes++;
		return Promise.resolve(ok());
	}
	receive_data(): Promise<Result<string[], string>> {
		const next = this.queue.shift();
		return next
			? Promise.resolve(next)
			: new Promise((resolve) => {
					this.pending = resolve;
				});
	}
	private deliver(result: Result<string[], string>) {
		const pending = this.pending;
		this.pending = undefined;
		if (pending) pending(result);
		else this.queue.push(result);
	}
	push(...frames: object[]) {
		this.deliver(ok(frames.map((frame) => JSON.stringify(frame))));
	}
	disconnect() {
		this.deliver(err("disconnected"));
	}
	dispose() {
		this.disconnect();
	}
}
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const declaration = (name: string, mode = "R") => ({
	name,
	type: "D",
	data: { name, mode, type: "F32", declaration: {} },
});
const update = (name: string, value: number, ts = "1000000000") => ({
	name,
	type: "U",
	data: { data: { decimal: value }, ts },
});

test("remote subscribers and late readers wait for fresh declarations after disconnect", async () => {
	const transport = new FixtureTransport();
	const table = new GlobalDataTable(
		new NetworkTopicStream<Transport>(transport),
	);
	const states: string[] = [];
	const catalogs: string[][] = [];
	const stop = subscribeToGdtTopic(
		"pressure",
		(state) => states.push(state.status),
		table,
	);
	const stopCatalog = subscribeToGdtTopicCatalog(
		(topics) => catalogs.push(topics.map(({ name }) => name)),
		table,
	);
	try {
		transport.push(declaration("pressure"), update("pressure", 10));
		await settle();
		expect(states).toEqual(["missing", "declared", "ready"]);
		transport.disconnect();
		await settle();
		expect(table.get_topic("pressure", TopicOpenMode.Read).isErr()).toBe(true);
		expect(table.get_remote_topic("pressure")?.disconnected).toBe(true);
		expect(table.get_remote_read_topics()[0]?.sample).toBe(undefined);
		expect(catalogs.at(-1)).toEqual([]);
		const late: string[] = [];
		const stopLate = subscribeToGdtTopic(
			"pressure",
			(state) => late.push(state.status),
			table,
		);
		try {
			expect(late).toEqual(["disconnected"]);
			transport.push(update("pressure", 99)); // No declaration in the new session.
			await settle();
			expect(late).toEqual(["disconnected"]);
			transport.push(declaration("pressure"));
			await settle();
			expect(table.get_topic("pressure", TopicOpenMode.Read).isErr()).toBe(
				true,
			);
			transport.push(update("pressure", 11, "2000000000"));
			await settle();
			expect(late).toEqual(["disconnected", "declared", "ready"]);
			expect(states).toEqual([
				"missing",
				"declared",
				"ready",
				"disconnected",
				"declared",
				"ready",
			]);
			expect(table.get_remote_topic("pressure")?.sample?.data).toEqual({
				decimal: 11,
			});
		} finally {
			stopLate();
		}
	} finally {
		stop();
		stopCatalog();
		table.dispose();
	}
});

test("replacement retires remote writers without removing locally initialized demo topics", async () => {
	const transport = new FixtureTransport();
	const table = new GlobalDataTable(
		new NetworkTopicStream<Transport>(transport),
	);
	const local = table.initialize_topic(
		"demo",
		TopicOpenMode.ReadWriteMany,
		DataTypes.F32,
		F32.from(1)._unsafeUnwrap(),
		Temporal.Now.instant(),
	);
	const states: string[] = [];
	const stop = subscribeToGdtTopic(
		"demo",
		(state) => states.push(state.status),
		table,
	);
	const next = new FixtureTransport();
	try {
		transport.push(declaration("remote", "RW"));
		await settle();
		expect(
			table.get_topic("remote", TopicOpenMode.ReadWrite)._unsafeUnwrapErr(),
		).toBe(Errors.ErrNoDataYet);
		transport.push(update("remote", 1));
		await settle();
		const retired = table
			.get_topic("remote", TopicOpenMode.ReadWrite)
			._unsafeUnwrap();
		table.replace_transport(next);
		expect(table.get_topic("remote", TopicOpenMode.ReadWrite).isErr()).toBe(
			true,
		);
		expect(() => retired.write_data(F32.from(2)._unsafeUnwrap())).toThrow(
			/no longer current/,
		);
		expect(next.writes).toBe(0);
		local.write_data(F32.from(2)._unsafeUnwrap());
		expect(states).toEqual(["ready", "ready"]);
		next.push(declaration("remote", "RW"), update("remote", 3));
		await settle();
		expect(table.get_topic("remote", TopicOpenMode.ReadWrite).isOk()).toBe(
			true,
		);
	} finally {
		stop();
		table.dispose();
	}
});

test("replacing the transport during a receive callback ignores the rest of the old batch", async () => {
	const transport = new FixtureTransport();
	const next = new FixtureTransport();
	const table = new GlobalDataTable(
		new NetworkTopicStream<Transport>(transport),
	);
	const stop = subscribeToGdtTopic(
		"first",
		(state) => {
			if (state.status === "ready") table.replace_transport(next);
		},
		table,
	);
	try {
		transport.push(
			declaration("first"),
			update("first", 1),
			declaration("obsolete"),
			update("obsolete", 2),
		);
		await settle();
		expect(table.get_remote_topic("obsolete")).toBe(undefined);
		expect(table.get_remote_topic("first")?.disconnected).toBe(true);
	} finally {
		stop();
		table.dispose();
	}
});
