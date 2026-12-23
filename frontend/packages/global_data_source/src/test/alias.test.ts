import { describe, expect, test } from "vitest";
import { Alias, AliasLevel, IdentType } from "../topic/alias.ts";
import { DataTypes } from "../literals.ts";

describe(AliasLevel, () => {
	test("Encode", () => {
		expect(new AliasLevel(IdentType.name, "name").encode_component()).toBe(
			"name",
		);
		expect(new AliasLevel(IdentType.index, 2).encode_component()).toBe("2");
		expect(new AliasLevel(IdentType.index, 3, true).encode_component()).toBe(
			"?3",
		);
		expect(
			new AliasLevel(
				IdentType.name,
				"name",
				false,
				DataTypes.I16,
			).encode_component(),
		).toBe("name:I16");
		expect(
			new AliasLevel(
				IdentType.name,
				"bru-h",
				true,
				DataTypes.I16,
			).encode_component(),
		).toBe("?bru-h:I16");
		expect(
			new AliasLevel(
				IdentType.name,
				"/@?:%",
				true,
				DataTypes.I16,
			).encode_component(),
		).toBe("?%2F%40%3F%3A%25:I16");
	});

	test("Parse ident only", () => {
		expect(
			AliasLevel.from_component(IdentType.name, "name")._unsafeUnwrap(),
		).toStrictEqual(new AliasLevel(IdentType.name, "name", false));
		expect(
			AliasLevel.from_component(IdentType.index, "1")._unsafeUnwrap(),
		).toStrictEqual(new AliasLevel(IdentType.index, 1, false));
		expect(
			AliasLevel.from_component(IdentType.index, "active")._unsafeUnwrap(),
		).toStrictEqual(new AliasLevel(IdentType.index, "active", false));
		expect(
			AliasLevel.from_component(IdentType.name, "1")._unsafeUnwrap(),
		).toStrictEqual(new AliasLevel(IdentType.name, "1", false));

		expect(
			AliasLevel.from_component(IdentType.index, "name").isErr(),
		).toStrictEqual(true);
	});

	test("Parse optional", () => {
		expect(
			AliasLevel.from_component(IdentType.name, "?name")._unsafeUnwrap(),
		).toStrictEqual(new AliasLevel(IdentType.name, "name", true));
		expect(
			AliasLevel.from_component(IdentType.index, "?1")._unsafeUnwrap(),
		).toStrictEqual(new AliasLevel(IdentType.index, 1, true));

		expect(
			AliasLevel.from_component(IdentType.name, "??name").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.name, "name?").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.name, "?name?name").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.name, "name??name").isErr(),
		).toStrictEqual(true);

		expect(
			AliasLevel.from_component(IdentType.index, "?name").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.index, "?1.2").isErr(),
		).toStrictEqual(true);
	});

	test("Parse type", () => {
		expect(
			AliasLevel.from_component(IdentType.name, "name:F32")._unsafeUnwrap(),
		).toStrictEqual(
			new AliasLevel(IdentType.name, "name", false, DataTypes.F32),
		);

		expect(
			AliasLevel.from_component(IdentType.name, "name:NIL32").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.name, ":F32").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.name, "name:").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.name, "name:F32:").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.index, ":2:F32").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.index, "1::F32").isErr(),
		).toStrictEqual(true);
	});

	test("Parse combined", () => {
		expect(
			AliasLevel.from_component(IdentType.name, "?name:F32")._unsafeUnwrap(),
		).toStrictEqual(
			new AliasLevel(IdentType.name, "name", true, DataTypes.F32),
		);

		expect(
			AliasLevel.from_component(IdentType.index, "?1:ADT")._unsafeUnwrap(),
		).toStrictEqual(new AliasLevel(IdentType.index, 1, true, DataTypes.ADT));

		expect(
			AliasLevel.from_component(IdentType.name, "?:F32").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.name, "name:?F32").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.index, "?:F32").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.index, "2:?F32").isErr(),
		).toStrictEqual(true);
		expect(
			AliasLevel.from_component(IdentType.index, "?name:F32").isErr(),
		).toStrictEqual(true);
	});
});

describe(Alias, () => {
	test("Parse Well Formed", () => {
		const initial = new Alias(new AliasLevel(IdentType.name, "hello"));

		initial.push(new AliasLevel(IdentType.name, "world"));
		expect(Alias.from_uri("/hello/world")._unsafeUnwrap()).toStrictEqual(
			initial,
		);
		expect(Alias.from_uri("hello/world")._unsafeUnwrap()).toStrictEqual(
			initial,
		);
		expect(Alias.from_uri("hello/world/")._unsafeUnwrap()).toStrictEqual(
			initial,
		);
		expect(Alias.from_uri("/hello/world/")._unsafeUnwrap()).toStrictEqual(
			initial,
		);

		initial.push(new AliasLevel(IdentType.index, 1));
		expect(Alias.from_uri("hello/world@1")._unsafeUnwrap()).toStrictEqual(
			initial,
		);

		initial.push(new AliasLevel(IdentType.index, 2));
		expect(Alias.from_uri("hello/world@1@2")._unsafeUnwrap()).toStrictEqual(
			initial,
		);

		initial.push(new AliasLevel(IdentType.index, 3, true));
		expect(Alias.from_uri("hello/world@1@2@?3")._unsafeUnwrap()).toStrictEqual(
			initial,
		);

		initial.push(new AliasLevel(IdentType.name, "4", true));
		expect(
			Alias.from_uri("hello/world@1@2@?3/?4")._unsafeUnwrap(),
		).toStrictEqual(initial);

		initial.push(
			new AliasLevel(IdentType.name, "array", true, DataTypes.Group),
		);
		expect(
			Alias.from_uri("hello/world@1@2@?3/?4/?array:Group")._unsafeUnwrap(),
		).toStrictEqual(initial);

		initial.push(
			new AliasLevel(IdentType.name, "number", false, DataTypes.F32),
		);
		expect(
			Alias.from_uri(
				"hello/world@1@2@?3/?4/?array:Group/number:F32",
			)._unsafeUnwrap(),
		).toStrictEqual(initial);
	});

	test("Parse Malformed", () => {
		expect(Alias.from_uri("@hello/world").isOk()).toStrictEqual(false);
		expect(Alias.from_uri("/hello/world@").isOk()).toStrictEqual(false);
		expect(Alias.from_uri("/hello:F32/world@F32").isOk()).toStrictEqual(false);
		expect(Alias.from_uri("/hello:/world").isOk()).toStrictEqual(false);
		expect(Alias.from_uri("/hello/world?").isOk()).toStrictEqual(false);
		expect(Alias.from_uri("/hello/world@1?").isOk()).toStrictEqual(false);
		expect(Alias.from_uri("/hello/:/world").isOk()).toStrictEqual(false);
		expect(Alias.from_uri("/hello/?/world").isOk()).toStrictEqual(false);
		expect(Alias.from_uri("/hello/@/world").isOk()).toStrictEqual(false);
		expect(Alias.from_uri("/hello//world").isOk()).toStrictEqual(false);
		expect(Alias.from_uri("/hello@@world").isOk()).toStrictEqual(false);
	});
});
