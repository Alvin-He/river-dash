import { expect, test, vi } from "vitest";
import { TransportWebsocket } from "../network_stream.ts";

class TestSocket {
	static readonly OPEN = 1;
	static instances: TestSocket[] = [];
	readonly readyState = TestSocket.OPEN;
	onmessage?: (event: { data: string }) => void;
	onclose?: () => void;
	constructor() {
		TestSocket.instances.push(this);
	}
	close() {
		this.onclose?.();
	}
	push(data: string) {
		this.onmessage?.({ data });
	}
}

test("a closed socket discards queued frames before receiving from its replacement", async () => {
	const original = globalThis.WebSocket;
	vi.useFakeTimers();
	TestSocket.instances = [];
	globalThis.WebSocket = TestSocket as unknown as typeof WebSocket;
	try {
		const transport = new TransportWebsocket(
			new URL("ws://localhost:9090/stream/ws"),
		);
		const first = TestSocket.instances[0]!;
		first.push("old frame");
		first.close();
		expect((await transport.receive_data()).isErr()).toBe(true);
		await vi.advanceTimersByTimeAsync(1000);
		const second = TestSocket.instances[1]!;
		expect(second).toBeDefined();
		first.push("late frame");
		second.push("new frame");
		expect((await transport.receive_data())._unsafeUnwrap()).toEqual([
			"new frame",
		]);
	} finally {
		globalThis.WebSocket = original;
		vi.useRealTimers();
	}
});
