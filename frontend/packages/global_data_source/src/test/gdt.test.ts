import { describe, expect, test, vi } from "vitest";
import { Errors, GlobalDataTable } from "../global_data_table.ts";
import { NetworkTopicStream, TransportNothing } from "../network_stream.ts";
import { err } from "neverthrow";
import {
	ADT,
	DataTypes,
	F32,
	F64,
	Group,
	I32,
	Message,
	U32,
} from "../types/types.ts";
import { Temporal } from "temporal-polyfill";
import { Topic } from "../topic/topic.ts";
import { Alias } from "../topic/alias.ts";

describe(GlobalDataTable, () => {
	const gdt = new GlobalDataTable(
		new NetworkTopicStream(new TransportNothing()),
	);

	const d1 = I32.from(10)._unsafeUnwrap();
	const d2 = I32.from(20)._unsafeUnwrap();
	const d3 = U32.from(30)._unsafeUnwrap();

	const t1 = Temporal.Now.instant();
	const t2 = t1.add({ seconds: 30 });
	const t3 = t2.add({ seconds: 30 });

	test("Create Topics", () => {
		gdt.create_topic("1", false, d1, t1);
		gdt.create_topic("2", false, d2);
		gdt.create_topic("3", true, d3);

		expect(gdt.get_all_topics()).toStrictEqual(["1", "2", "3"]);
	});

	test("Get Topics", () => {
		expect(gdt.get_topic("1").isOk()).toBe(true);
		expect(gdt.get_topic("1")._unsafeUnwrap().get_data_reference()).toBe(d1);
		expect(gdt.get_topic("1")._unsafeUnwrap().get_last_update_time()).toBe(t1);

		expect(gdt.get_topic("2").isOk()).toBe(true);
		expect(gdt.get_topic("2")._unsafeUnwrap().get_data_reference()).toBe(d2);
		expect(gdt.get_topic("2")._unsafeUnwrap().get_last_update_time()).toBe(
			undefined,
		);

		expect(gdt.get_topic("3").isOk()).toBe(true);
		expect(gdt.get_topic("3")._unsafeUnwrap().get_data_reference()).toBe(d3);
		expect(gdt.get_topic("3")._unsafeUnwrap().get_last_update_time()).toBe(
			undefined,
		);
		expect(gdt.get_topic("3")._unsafeUnwrap().notify_ts(t2).isOk()).toBe(true);
		expect(gdt.get_topic("3")._unsafeUnwrap().get_last_update_time()).toBe(t2);
	});

	test("Resolve Topics", () => {
		expect(gdt.resolve_alias(Alias.from_uri("1")._unsafeUnwrap()).isOk()).toBe(
			true,
		);
		expect(
			gdt.resolve_alias(Alias.from_uri("1:I32")._unsafeUnwrap()).isOk(),
		).toBe(true);
		expect(
			gdt.resolve_alias(Alias.from_uri("1:F32")._unsafeUnwrap()).isOk(),
		).toBe(false);
		expect(
			gdt
				.resolve_alias(Alias.from_uri("1")._unsafeUnwrap())
				._unsafeUnwrap()
				?.get_data_reference(),
		).toBe(d1);

		expect(
			gdt.resolve_alias(Alias.from_uri("nothing")._unsafeUnwrap()).isOk(),
		).toBe(false);
	});

	test("Update Nested Topics", () => {
		gdt.create_topic(
			"g1",
			true,
			new Group()
				.add_value(d1, "d1")
				.add_value(new Group().add_value(d2, "d2"), "g2")
				.add_value(
					new ADT().associate(0, "d3", d3).associate(1, "msg", new Message()),
					"adt",
				),
		);

		expect(
			gdt.resolve_alias(Alias.from_uri("/g1/d1")._unsafeUnwrap()).isOk(),
		).toBe(true);
		let td1 = gdt
			.resolve_alias(Alias.from_uri("/g1/d1")._unsafeUnwrap())
			._unsafeUnwrap();
		let td2 = gdt
			.resolve_alias(Alias.from_uri("/g1/g2/d2")._unsafeUnwrap())
			._unsafeUnwrap();
		let tadt = gdt
			.resolve_alias(Alias.from_uri("/g1/adt")._unsafeUnwrap())
			._unsafeUnwrap();
		let tadt_active = gdt
			.resolve_alias(Alias.from_uri("/g1/adt@active")._unsafeUnwrap())
			._unsafeUnwrap();
		let td3 = gdt
			.resolve_alias(Alias.from_uri("/g1/adt/d3")._unsafeUnwrap())
			._unsafeUnwrap();
		let tmsg = gdt
			.resolve_alias(Alias.from_uri("/g1/adt/msg")._unsafeUnwrap())
			._unsafeUnwrap();

		td1?.notify_ts(t1);
		expect(td2?.get_last_update_time()).toBe(t1);
		expect(tadt?.get_last_update_time()).toBe(t1);
		expect(tadt_active?.get_last_update_time()).toBe(t1);
		expect(td3?.get_last_update_time()).toBe(t1);
		expect(tmsg?.get_last_update_time()).toBe(t1);

		expect(tadt_active?.get_data_reference().TYPE).toBe(DataTypes.ADT);
		expect(tadt?.get_data_reference().set_string?.("msg").isOk()).toBe(true);
		expect(tadt_active?.get_data_reference().TYPE).toBe(DataTypes.Message);
		expect(tadt_active?.get_data_reference().TYPE).toBe(DataTypes.Message);

		expect(tadt?.get_data_reference().set_string?.("d3").isOk()).toBe(true);
		expect(tadt_active?.get_data_reference().TYPE).toBe(d3.TYPE);
		expect(tadt_active?.get_data_reference().set_numeric?.(20).isOk()).toBe(
			true,
		);
		expect(d3.get()).toBe(20);

		tadt_active?.notify_ts(t2);
		expect(td1?.get_last_update_time()).toBe(t2);
		tmsg?.notify_ts(t3);
		expect(td1?.get_last_update_time()).toBe(t2);
		expect(tadt_active?.get_data_reference().TYPE).toBe(d3.TYPE);
	});
});
