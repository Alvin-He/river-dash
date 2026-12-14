import { GDT, type GlobalDataTable } from "@river-dash/global-data-source";
import {
	DataTypes,
	TopicOpenMode,
} from "@river-dash/global-data-source/literals";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { Message } from "@river-dash/global-data-source/types";
import {
	STREAM_ADDRESS_TOPIC,
	COMMAND_ADDRESS_TOPIC,
} from "../../protocol/nileTopics";

type AddressTopic = typeof STREAM_ADDRESS_TOPIC | typeof COMMAND_ADDRESS_TOPIC;

/** NILE accepts TCP destinations via Rust's ToSocketAddrs: DNS, IPv4 or bracketed IPv6. */
export function validateStandAddress(input: string): string {
	const address = input.trim();
	const match = /^(\[[0-9a-fA-F:.]+\]|[a-zA-Z0-9.-]+):(\d{1,5})$/.exec(address);
	if (!match)
		throw new Error(
			"Enter a host and port, such as 192.168.1.10:8369 or [::1]:8369.",
		);
	const [, host, port] = match;
	if (Number(port) < 1 || Number(port) > 65535)
		throw new Error("Port must be between 1 and 65535.");
	if (host.startsWith("[")) {
		try {
			new URL(`http://${host}`);
		} catch {
			throw new Error("Invalid IPv6 address.");
		}
	} else if (/^[0-9.]+$/.test(host)) {
		const octets = host.split(".");
		if (
			octets.length !== 4 ||
			octets.some(
				(part) => !/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255,
			)
		) {
			throw new Error("Invalid IPv4 address.");
		}
	} else {
		const labels = host.replace(/\.$/, "").split(".");
		if (
			host.length > 253 ||
			labels.some(
				(label) =>
					!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(label),
			)
		) {
			throw new Error("Invalid hostname.");
		}
	}
	return address;
}

/** A submitted address is not proof of a completed connection. */
export async function requestStandConnection(
	topic: AddressTopic,
	input: string,
	table: GlobalDataTable<Transport> = GDT,
): Promise<string> {
	const address = validateStandAddress(input);
	const state = table.get_remote_topic(topic);
	if (
		!state?.sample ||
		state.disconnected ||
		state.info.mode !== TopicOpenMode.ReadWriteMany ||
		state.info.type !== DataTypes.Message
	) {
		throw new Error("Backend address topic is unavailable.");
	}
	await table.send_remote_update(topic, new Message(address));
	return address;
}
