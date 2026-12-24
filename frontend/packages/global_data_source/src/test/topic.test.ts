import { describe, expect, test, vi } from "vitest";
import { EventTopicUpdate } from "../topic/topic.ts";
import { F32 } from "../types/types.ts";
import { Topic } from "../topic/topic.ts";
import { Temporal } from "temporal-polyfill";
import { Alias, AliasLevel } from "../topic/alias.ts";
import { ok } from "neverthrow";

describe(Topic, () => {
	const t1 = Temporal.Now.instant();
	const t2 = t1.add({ seconds: 20 });
	const d1 = F32.from(230)._unsafeUnwrap();

	const t = new Topic(
		Alias.from_uri("/hello/world")._unsafeUnwrap(),
		(t, ts) => ok(),
		d1,
		t1,
	);

	test("Topic Creation", () => {
		expect(t.get_last_update_time()).toBe(t1);
		expect(t.get_alias().to_uri()).toBe("/hello/world");
		expect(t.has_data()).toBe(true);
		expect(t.get_data_reference()).toBe(d1);
		expect(t.has_data()).toBe(false);
	});

	test("Topic Notify", () => {
		const eh = vi.fn((e: Event) => {
			const u = e as EventTopicUpdate;
			expect(u.m_delta.seconds).toBe(20);
			expect(u.m_topic).toBe(t);
			expect(u.m_topic.has_data()).toBe(true); // had data does not change when accessing data asynchronously
		});

		EventTopicUpdate.add_listener_to(t, eh);
		expect(t.get_data_reference().set_numeric?.(110).isOk()).toBe(true);
		t.notify_ts(t2);
		expect(eh).toHaveBeenCalled();
		expect(t.has_data()).toBe(true);
		expect(t.get_data_reference()).toBe(d1);
		expect(d1.get()).toEqual(110);
		expect(t.has_data()).toBe(false);
	});
});
