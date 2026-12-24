import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { GlobalDataTable } from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import {
	listSchemaFields,
	parseGdtSchema,
	schemaFromDeclaration,
	type GdtSchema,
	type GdtTopicBinding as Binding,
} from "../../data/gdt/gdtBinding";
import type { GdtSchemaKind_t } from "../../config/gdtEnums";
import { GDT_FIELD_KIND } from "../../data/gdt/gdtFieldTypes";
import styles from "./GdtTopicBinding.module.css";

/** Handles blank schema. */
const blankSchema = (): GdtSchema => ({ kind: "number-sized" });

/** Handles new schema. */
function newSchema(kind: GdtSchemaKind_t): GdtSchema {
	switch (kind) {
		case "message":
			return { kind };
		case "enum":
			return { kind, variants: [{ name: "Unknown", discriminant: 0 }] };
		case "record":
		case "group":
			return { kind, fields: [{ name: "Value", schema: blankSchema() }] };
		case "adt":
			return {
				kind,
				variants: [{ name: "Value", discriminant: 0, schema: blankSchema() }],
			};
		default:
			return blankSchema();
	}
}

/** Handles schema editor. */
function SchemaEditor({
	schema,
	onChange,
	depth = 0,
}: {
	schema: GdtSchema;
	onChange: (schema: GdtSchema) => void;
	depth?: number;
}) {
	/** Set kind. */
	function setKind(kind: GdtSchemaKind_t) {
		onChange(newSchema(kind));
	}
	return (
		<div
			className={styles.schemaNode}
			style={{ marginInlineStart: depth ? 12 : 0 }}
		>
			<label>
				Type
				<select
					value={schema.kind}
					onChange={(event) => setKind(event.target.value as GdtSchemaKind_t)}
				>
					<option value="number-sized">NumberSized</option>
					<option value="message">Message</option>
					<option value="enum">Enum</option>
					<option value="record">Record</option>
					<option value="group">Group</option>
					<option value="adt">ADT</option>
				</select>
			</label>
			{schema.kind === "record" || schema.kind === "group" ? (
				<div className={styles.schemaChildren}>
					{schema.fields.map((field, index) => (
						<div className={styles.schemaChild} key={index}>
							<label>
								Field name
								<input
									value={field.name}
									maxLength={100}
									onChange={(event) => {
										const fields = [...schema.fields];
										fields[index] = { ...field, name: event.target.value };
										onChange({ ...schema, fields });
									}}
								/>
							</label>
							<SchemaEditor
								schema={field.schema}
								depth={depth + 1}
								onChange={(child) => {
									const fields = [...schema.fields];
									fields[index] = { ...field, schema: child };
									onChange({ ...schema, fields });
								}}
							/>
							<button
								type="button"
								onClick={() =>
									onChange({
										...schema,
										fields: schema.fields.filter(
											(_, itemIndex) => itemIndex !== index,
										),
									})
								}
							>
								Remove field
							</button>
						</div>
					))}
					<button
						type="button"
						onClick={() =>
							onChange({
								...schema,
								fields: [
									...schema.fields,
									{
										name: `Field ${schema.fields.length + 1}`,
										schema: blankSchema(),
									},
								],
							})
						}
					>
						Add field
					</button>
				</div>
			) : null}
			{schema.kind === "enum" ? (
				<div className={styles.schemaChildren}>
					{schema.variants.map((variant, index) => (
						<div className={styles.schemaChild} key={index}>
							<label>
								Variant label
								<input
									value={variant.name}
									maxLength={100}
									onChange={(event) => {
										const variants = [...schema.variants];
										variants[index] = { ...variant, name: event.target.value };
										onChange({ ...schema, variants });
									}}
								/>
							</label>
							<label>
								Discriminant
								<input
									type="number"
									step="1"
									value={variant.discriminant}
									onChange={(event) => {
										const variants = [...schema.variants];
										const discriminant = Number(event.target.value);
										variants[index] = {
											...variant,
											discriminant: Number.isSafeInteger(discriminant)
												? discriminant
												: variant.discriminant,
										};
										onChange({ ...schema, variants });
									}}
								/>
							</label>
							<button
								type="button"
								onClick={() =>
									onChange({
										...schema,
										variants: schema.variants.filter(
											(_, itemIndex) => itemIndex !== index,
										),
									})
								}
							>
								Remove variant
							</button>
						</div>
					))}
					<button
						type="button"
						onClick={() =>
							onChange({
								...schema,
								variants: [
									...schema.variants,
									{
										name: `Variant ${schema.variants.length + 1}`,
										discriminant: schema.variants.length,
									},
								],
							})
						}
					>
						Add variant
					</button>
				</div>
			) : null}
			{schema.kind === "adt" ? (
				<div className={styles.schemaChildren}>
					{schema.variants.map((variant, index) => (
						<div className={styles.schemaChild} key={index}>
							<label>
								Variant label
								<input
									value={variant.name}
									maxLength={100}
									onChange={(event) => {
										const variants = [...schema.variants];
										variants[index] = { ...variant, name: event.target.value };
										onChange({ ...schema, variants });
									}}
								/>
							</label>
							<label>
								Discriminant
								<input
									type="number"
									step="1"
									value={variant.discriminant}
									onChange={(event) => {
										const variants = [...schema.variants];
										const discriminant = Number(event.target.value);
										variants[index] = {
											...variant,
											discriminant: Number.isSafeInteger(discriminant)
												? discriminant
												: variant.discriminant,
										};
										onChange({ ...schema, variants });
									}}
								/>
							</label>
							<SchemaEditor
								schema={variant.schema}
								depth={depth + 1}
								onChange={(child) => {
									const variants = [...schema.variants];
									variants[index] = { ...variant, schema: child };
									onChange({ ...schema, variants });
								}}
							/>
							<button
								type="button"
								onClick={() =>
									onChange({
										...schema,
										variants: schema.variants.filter(
											(_, itemIndex) => itemIndex !== index,
										),
									})
								}
							>
								Remove variant
							</button>
						</div>
					))}
					<button
						type="button"
						onClick={() =>
							onChange({
								...schema,
								variants: [
									...schema.variants,
									{
										name: `Variant ${schema.variants.length + 1}`,
										discriminant: schema.variants.length,
										schema: blankSchema(),
									},
								],
							})
						}
					>
						Add variant
					</button>
				</div>
			) : null}
		</div>
	);
}

/** Renders the GdtTopicBinding component. */
export function GdtTopicBinding({
	table,
	binding,
	onChange,
	numericOnly = false,
	label = "Topic",
}: {
	table: GlobalDataTable<Transport>;
	binding?: Binding;
	onChange: (binding: Binding | undefined) => void;
	numericOnly?: boolean;
	label?: string;
}) {
	const [open, setOpen] = useState(false);
	const [topicName, setTopicName] = useState(binding?.topicName ?? "");
	const [schema, setSchema] = useState<GdtSchema>(
		() => binding?.manualSchema ?? blankSchema(),
	);
	const [pathKey, setPathKey] = useState(
		binding ? JSON.stringify(binding.fieldPath) : "",
	);
	const [unit, setUnit] = useState(binding?.unit ?? "");
	const [error, setError] = useState("");

	const activeSchema = schema;
	const fields = useMemo(
		() =>
			listSchemaFields(activeSchema).filter(
				(field) => !numericOnly || field.kind === GDT_FIELD_KIND.Number,
			),
		[activeSchema, numericOnly],
	);
	const selectedField = fields.find((field) => field.pathKey === pathKey);

	/** Start edit. */
	function startEdit() {
		setTopicName(binding?.topicName ?? "");
		setSchema(binding?.manualSchema ?? blankSchema());
		setPathKey(binding ? JSON.stringify(binding.fieldPath) : "");
		setUnit(binding?.unit ?? "");
		setError("");
		setOpen(true);
	}

	/** Loads one explicitly named v2 topic declaration, if it is present. */
	function loadCurrentDeclaration() {
		const result = table.get_topic(topicName.trim());
		if (result.isErr()) {
			setError("That topic is not currently declared.");
			return;
		}
		const nextSchema = schemaFromDeclaration(result.value.get_data_reference());
		setSchema(nextSchema);
		const available = listSchemaFields(nextSchema).filter(
			(field) => !numericOnly || field.kind === GDT_FIELD_KIND.Number,
		);
		setPathKey(available[0]?.pathKey ?? "");
		setError("");
	}

	/** Handles save. */
	function save() {
		if (!topicName.trim()) {
			setError("Enter a topic name.");
			return;
		}
		if (!selectedField) {
			setError(numericOnly ? "Choose a numeric field." : "Choose a field.");
			return;
		}
		onChange({
			topicName: topicName.trim(),
			fieldPath: selectedField.path,
			manualSchema: parseGdtSchema(activeSchema),
			unit: unit.trim().slice(0, 24),
		});
		setOpen(false);
	}

	const buttonText = binding
		? `${binding.topicName}${binding.fieldPath.length ? ` · ${listSchemaFields(binding.manualSchema).find((field) => JSON.stringify(field.path) === JSON.stringify(binding.fieldPath))?.label ?? "field"}` : ""}`
		: "Not Set";

	return (
		<>
			<button
				type="button"
				className={styles.bindingButton}
				onClick={startEdit}
				title={`${label}: ${buttonText}`}
			>
				<span className={styles.bindingLabel}>{label}</span>
				<span className={styles.bindingValue}>{buttonText}</span>
			</button>
			{open &&
				createPortal(
					<div
						className={styles.backdrop}
						role="presentation"
						onMouseDown={(event) => {
							if (event.target === event.currentTarget) setOpen(false);
						}}
					>
						<section
							className={styles.dialog}
							role="dialog"
							aria-modal="true"
							aria-label={`Select ${label}`}
						>
							<header className={styles.heading}>
								<div>
									<strong>Configure {label}</strong>
									<p>
										Enter a topic name, then load its current declaration or
										configure a schema manually.
									</p>
								</div>
								<button
									type="button"
									aria-label="Close topic picker"
									onClick={() => setOpen(false)}
								>
									×
								</button>
							</header>
							<label className={styles.topicName}>
								Topic name
								<input
									value={topicName}
									onChange={(event) => {
										setTopicName(event.target.value);
										setPathKey("");
									}}
									placeholder="Exact topic name"
								/>
							</label>
							<button type="button" onClick={loadCurrentDeclaration}>
								Load current declaration
							</button>
							<SchemaEditor schema={schema} onChange={setSchema} />
							<label className={styles.fieldSelect}>
								Field{fields.length === 1 ? "" : " path"}
								<select
									value={pathKey}
									onChange={(event) => setPathKey(event.target.value)}
								>
									<option value="">Choose a field</option>
									{fields.map((field) => (
										<option key={field.pathKey} value={field.pathKey}>
											{field.label}
										</option>
									))}
								</select>
							</label>
							<label className={styles.fieldSelect}>
								Unit (optional)
								<input
									value={unit}
									maxLength={24}
									onChange={(event) => setUnit(event.target.value)}
									placeholder="e.g. kPa"
								/>
							</label>
							{error && (
								<p className={styles.error} role="alert">
									{error}
								</p>
							)}
							<footer>
								{binding && (
									<button
										type="button"
										onClick={() => {
											onChange(undefined);
											setOpen(false);
										}}
									>
										Clear
									</button>
								)}
								<span />
								<button type="button" onClick={() => setOpen(false)}>
									Cancel
								</button>
								<button type="button" onClick={save}>
									Save
								</button>
							</footer>
						</section>
					</div>,
					document.body,
				)}
		</>
	);
}
