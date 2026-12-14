import { describe, expect, test } from "vitest";
import {
	DataTypes,
	TopicOpenMode,
} from "@river-dash/global-data-source/literals";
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
} from "@river-dash/global-data-source/types";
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
			.add_value(U16.from(0)._unsafeUnwrap(), "Count", U16.TYPE)
			.add_value(new Enum().associate(0, "Off"), "State", Enum.TYPE)
			.add_value(new Message(), "Note", Message.TYPE);

		expect(
			listSchemaFields(schemaFromDeclaration(declaration))
				.filter((field) => field.kind === GDT_FIELD_KIND.Number)
				.map((field) => field.label),
		).toEqual(["Count"]);
	});

	test("resolves multiple bindings from one compiled topic value", () => {
		const declaration = new Record()
			.add_value(F32.from(0)._unsafeUnwrap(), "Pressure", F32.TYPE)
			.add_value(F32.from(0)._unsafeUnwrap(), "Temperature", F32.TYPE);
		const value = new Record()
			.add_value(F32.from(101.25)._unsafeUnwrap(), "Pressure", F32.TYPE)
			.add_value(F32.from(293.5)._unsafeUnwrap(), "Temperature", F32.TYPE);
		const info = {
			name: "sensors",
			mode: TopicOpenMode.Read,
			type: Record.TYPE,
			declaration,
		};
		const manualSchema = schemaFromDeclaration(declaration);
		const results = resolveGdtBindingValues(
			[
				{
					topicName: info.name,
					fieldPath: [{ kind: "field", index: 0 }],
					manualSchema,
					unit: "kPa",
				},
				{
					topicName: info.name,
					fieldPath: [{ kind: "field", index: 1 }],
					manualSchema,
					unit: "K",
				},
			],
			info,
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
				.add_value(F32.from(0)._unsafeUnwrap(), "Reading", F32.TYPE)
				.add_value(F32.from(0)._unsafeUnwrap(), "Reading", F32.TYPE),
			Group.TYPE,
		);
		const activeGroup = new Group()
			.add_value(F32.from(101.25)._unsafeUnwrap(), "Reading", F32.TYPE)
			.add_value(F32.from(293.5)._unsafeUnwrap(), "Reading", F32.TYPE);
		const value = new ADT().associate(7, "Pressure", activeGroup, Group.TYPE);
		value.set_active(7)._unsafeUnwrap();
		const info = {
			name: "variant-sensors",
			mode: TopicOpenMode.Read,
			type: DataTypes.ADT,
			declaration,
		};
		const manualSchema = schemaFromDeclaration(declaration);
		const variantPath = { kind: "variant" as const, discriminant: 7 };
		const firstBinding = {
			topicName: info.name,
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
		const batched = resolveGdtBindingValues(bindings, info, value);
		const individual = bindings.map((binding) =>
			resolveGdtBindingValue(binding, info, value),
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
			resolveGdtBindingValues(
				bindings.slice(0, 1),
				{ ...info, type: DataTypes.F32, declaration: replacement },
				replacement,
			)[0]?.status,
		).toBe(GDT_VALUE_STATUS.SchemaMismatch);
	});

	test("describes and reads nested record numeric fields", () => {
		const declaration = new Record()
			.add_value(F32.from(0)._unsafeUnwrap(), "Pressure", F32.TYPE)
			.add_value(
				new Record().add_value(F32.from(0)._unsafeUnwrap(), "Inner", F32.TYPE),
				"Nested",
				Record.TYPE,
			);
		const value = new Record()
			.add_value(F32.from(101.25)._unsafeUnwrap(), "Pressure", F32.TYPE)
			.add_value(
				new Record().add_value(
					F32.from(2.5)._unsafeUnwrap(),
					"Inner",
					F32.TYPE,
				),
				"Nested",
				Record.TYPE,
			);
		const info = {
			name: "sensors",
			mode: TopicOpenMode.Read,
			type: Record.TYPE,
			declaration,
		};
		const schema = schemaFromDeclaration(declaration);
		const fields = listSchemaFields(schema);
		const values = flattenGdtTopicValue(info, value);

		expect(fields.map((field) => field.label)).toEqual([
			"Pressure",
			"Nested / Inner",
		]);
		expect(values.map((field) => field.value)).toEqual([101.25, 2.5]);
	});

	test("keeps large integer leaves as text when they exceed safe number range", () => {
		const value = I64.from(9_007_199_254_740_993n)._unsafeUnwrap();
		const info = {
			name: "counter",
			mode: TopicOpenMode.Read,
			type: I64.TYPE,
			declaration: value,
		};
		expect(flattenGdtTopicValue(info, value)[0]?.value).toBe(
			"9007199254740993",
		);
	});

	test("resolves a selected bound field and reports mismatches or missing values", () => {
		const declaration = F32.from(0)._unsafeUnwrap();
		const value = F32.from(101.25)._unsafeUnwrap();
		const info = {
			name: "pressure",
			mode: TopicOpenMode.Read,
			type: F32.TYPE,
			declaration,
		};
		const binding = {
			topicName: "pressure",
			fieldPath: [],
			manualSchema: schemaFromDeclaration(declaration),
			unit: "kPa",
		};

		expect(resolveGdtBindingValue(binding, info, value)).toMatchObject({
			status: GDT_VALUE_STATUS.Ready,
			field: { value: 101.25 },
		});
		expect(
			resolveGdtBindingValue(
				{ ...binding, manualSchema: { kind: "message" } },
				info,
				value,
			).status,
		).toBe(GDT_VALUE_STATUS.SchemaMismatch);
		expect(
			resolveGdtBindingValue(
				{ ...binding, fieldPath: [{ kind: "field", index: 0 }] },
				info,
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
