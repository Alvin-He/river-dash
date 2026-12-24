import { describe, expect, test } from "vitest";
import {
	Enum,
	ADT,
	F32,
	F64,
	I16,
	I32,
	I64,
	Message,
	Record,
	Group,
	U16,
	U32,
	U64,
} from "@river-dash/global-data-source/types/types";
import {
	gdtChannelIdForBinding,
	flattenGdtTopicValue,
	listSchemaFields,
	parseGdtSchema,
	parseGdtTopicBinding,
	resolveGdtBindingValue,
	resolveGdtBindingValues,
	schemaFromDeclaration,
} from "../gdtBinding";
import { GDT_FIELD_KIND } from "../gdtFieldTypes";
import { GDT_VALUE_STATUS } from "../../../config/gdtEnums";

describe("GDT binding schema", () => {
	test("classifies only the eight concrete numeric GDT declarations as numeric", () => {
		const numericDeclarations = [
			I16.from(0)._unsafeUnwrap(),
			I32.from(0)._unsafeUnwrap(),
			I64.from(0n)._unsafeUnwrap(),
			U16.from(0)._unsafeUnwrap(),
			U32.from(0)._unsafeUnwrap(),
			U64.from(0n)._unsafeUnwrap(),
			F32.from(0)._unsafeUnwrap(),
			F64.from(0)._unsafeUnwrap(),
		];

		expect(
			numericDeclarations.map((value) => schemaFromDeclaration(value).kind),
		).toEqual(numericDeclarations.map(() => "number-sized"));
		expect(schemaFromDeclaration(new Enum().associate(0, "Off")).kind).toBe(
			"enum",
		);
		expect(schemaFromDeclaration(new Message()).kind).toBe("message");
	});

	test("auto-discovery field enumeration skips enum and message declarations", () => {
		const declaration = new Record()
			.add_value(U16.from(0)._unsafeUnwrap(), "Count")
			.add_value(new Enum().associate(0, "Off"), "State")
			.add_value(new Message(), "Note");

		expect(
			listSchemaFields(schemaFromDeclaration(declaration))
				.filter((field) => field.kind === GDT_FIELD_KIND.Number)
				.map((field) => field.label),
		).toEqual(["Count"]);
	});

	test("resolves multiple bindings from one compiled topic value", () => {
		const declaration = new Record()
			.add_value(F32.from(0)._unsafeUnwrap(), "Pressure")
			.add_value(F32.from(0)._unsafeUnwrap(), "Temperature");
		const value = new Record()
			.add_value(F32.from(101.25)._unsafeUnwrap(), "Pressure")
			.add_value(F32.from(293.5)._unsafeUnwrap(), "Temperature");
		const topicName = "sensors";
		const manualSchema = schemaFromDeclaration(declaration);
		const results = resolveGdtBindingValues(
			[
				{
					topicName,
					fieldPath: [{ kind: "field", index: 0 }],
					manualSchema,
					unit: "kPa",
				},
				{
					topicName,
					fieldPath: [{ kind: "field", index: 1 }],
					manualSchema,
					unit: "K",
				},
			],
			declaration,
			value,
		);

		expect(results).toMatchObject([
			{ status: GDT_VALUE_STATUS.Ready, field: { value: 101.25 } },
			{ status: GDT_VALUE_STATUS.Ready, field: { value: 293.5 } },
		]);
	});

	test("batch resolution matches individual resolution for variants and invalid paths", () => {
		const declaration = new ADT().associate(
			7,
			"Pressure",
			new Group()
				.add_value(F32.from(0)._unsafeUnwrap(), "Reading A")
				.add_value(F32.from(0)._unsafeUnwrap(), "Reading B"),
		);
		const activeGroup = new Group()
			.add_value(F32.from(101.25)._unsafeUnwrap(), "Reading A")
			.add_value(F32.from(293.5)._unsafeUnwrap(), "Reading B");
		const value = new ADT().associate(7, "Pressure", activeGroup);
		value.set_active(7)._unsafeUnwrap();
		const topicName = "variant-sensors";
		const manualSchema = schemaFromDeclaration(declaration);
		const variantPath = { kind: "variant" as const, discriminant: 7 };
		const firstBinding = {
			topicName,
			fieldPath: [variantPath, { kind: "field" as const, index: 0 }],
			manualSchema,
			unit: "kPa",
		};
		const secondBinding = {
			...firstBinding,
			fieldPath: [variantPath, { kind: "field" as const, index: 1 }],
		};
		const missingBinding = {
			...firstBinding,
			fieldPath: [variantPath, { kind: "field" as const, index: 2 }],
		};
		const mismatchedBinding = {
			...firstBinding,
			manualSchema: { kind: "message" as const },
		};
		const bindings = [
			firstBinding,
			secondBinding,
			missingBinding,
			mismatchedBinding,
		];
		const batched = resolveGdtBindingValues(bindings, declaration, value);
		const individual = bindings.map((binding) =>
			resolveGdtBindingValue(binding, declaration, value),
		);

		expect(batched).toEqual(individual);
		expect(batched.map(({ status }) => status)).toEqual([
			GDT_VALUE_STATUS.Ready,
			GDT_VALUE_STATUS.Ready,
			GDT_VALUE_STATUS.Unavailable,
			GDT_VALUE_STATUS.SchemaMismatch,
		]);
		expect(batched[0]).toMatchObject({ field: { value: 101.25 } });
		expect(batched[1]).toMatchObject({ field: { value: 293.5 } });
		expect(gdtChannelIdForBinding(firstBinding)).not.toBe(
			gdtChannelIdForBinding(secondBinding),
		);

		const replacement = F32.from(0)._unsafeUnwrap();
		expect(
			resolveGdtBindingValues(bindings.slice(0, 1), replacement, replacement)[0]
				?.status,
		).toBe(GDT_VALUE_STATUS.SchemaMismatch);
	});

	test("describes and reads nested record numeric fields", () => {
		const declaration = new Record()
			.add_value(F32.from(0)._unsafeUnwrap(), "Pressure")
			.add_value(
				new Record().add_value(F32.from(0)._unsafeUnwrap(), "Inner"),
				"Nested",
			);
		const value = new Record()
			.add_value(F32.from(101.25)._unsafeUnwrap(), "Pressure")
			.add_value(
				new Record().add_value(F32.from(2.5)._unsafeUnwrap(), "Inner"),
				"Nested",
			);
		const schema = schemaFromDeclaration(declaration);
		const fields = listSchemaFields(schema);
		const values = flattenGdtTopicValue(declaration, value);

		expect(fields.map((field) => field.label)).toEqual([
			"Pressure",
			"Nested / Inner",
		]);
		expect(values.map((field) => field.value)).toEqual([101.25, 2.5]);
	});

	test("keeps large integer leaves as text when they exceed safe number range", () => {
		const value = I64.from(9_007_199_254_740_993n)._unsafeUnwrap();
		expect(flattenGdtTopicValue(value, value)[0]?.value).toBe(
			"9007199254740993",
		);
	});

	test("resolves a selected bound field and reports mismatches or missing values", () => {
		const declaration = F32.from(0)._unsafeUnwrap();
		const value = F32.from(101.25)._unsafeUnwrap();
		const binding = {
			topicName: "pressure",
			fieldPath: [],
			manualSchema: schemaFromDeclaration(declaration),
			unit: "kPa",
		};

		expect(resolveGdtBindingValue(binding, declaration, value)).toMatchObject({
			status: GDT_VALUE_STATUS.Ready,
			field: { value: 101.25 },
		});
		expect(
			resolveGdtBindingValue(
				{ ...binding, manualSchema: { kind: "message" } },
				declaration,
				value,
			).status,
		).toBe(GDT_VALUE_STATUS.SchemaMismatch);
		expect(
			resolveGdtBindingValue(
				{ ...binding, fieldPath: [{ kind: "field", index: 0 }] },
				declaration,
				value,
			).status,
		).toBe(GDT_VALUE_STATUS.Unavailable);
	});

	test("parses bounded nested schemas and topic bindings from JSON", () => {
		const binding = parseGdtTopicBinding({
			topicName: "test/topic",
			fieldPath: [{ kind: "field", index: 0 }],
			manualSchema: {
				kind: "record",
				fields: [{ name: "Pressure", schema: { kind: "number-sized" } }],
			},
			unit: "kPa",
		});
		expect(binding?.topicName).toBe("test/topic");
		expect(binding?.manualSchema.kind).toBe("record");
		expect(parseGdtSchema({ kind: "made-up" })).toEqual({
			kind: "number-sized",
		});
	});

	test("resolves a selected GDT field to its shared flattened channel ID", () => {
		const schema = {
			kind: "group" as const,
			fields: [
				{ name: "Pressure", schema: { kind: "number-sized" as const } },
				{ name: "Pressure", schema: { kind: "number-sized" as const } },
			],
		};
		expect(
			gdtChannelIdForBinding({
				topicName: "stand/telemetry",
				fieldPath: [{ kind: "field", index: 1 }],
				manualSchema: schema,
				unit: "kPa",
			}),
		).toBe("gdt/stand~1telemetry/Pressure~21");
	});
});
