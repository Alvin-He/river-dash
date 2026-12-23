import "./topic/topic.ts";
import { GDT } from "./global_data_table.ts";
import * as RiverDashTypes from "./types/types.ts";

/** Exercises reading and writing GDT values during local development. */
function test() {
	const _a = GDT.get_topic("hello").match(
		(t) => {
			return t.get_data_reference() as RiverDashTypes.F32;
		},
		(_e) => {
			throw new Error("Bruh");
		},
	);

	new RiverDashTypes.ADT()
		.associate(12, "name", RiverDashTypes.F32.from(12)._unsafeUnwrap())
		.set_active(2);

	GDT.create_topic(
		"hellowrold",
		true,
		RiverDashTypes.F32.from(32)._unsafeUnwrap(),
	);
}

test();
