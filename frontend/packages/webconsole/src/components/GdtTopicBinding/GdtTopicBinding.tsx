import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
	getGdtTopicCatalog,
	subscribeToGdtTopicCatalog,
} from "@river-dash/global-data-source/topic_subscription";
import type { TopicInfo } from "@river-dash/global-data-source/global_data_table";
import {
	listSchemaFields,
	parseGdtSchema,
	schemaFromDeclaration,
	type GdtSchema,
	type GdtTopicBinding as Binding,
} from "../../data/gdt/gdtBinding";
import type { GdtSchemaKind_t } from "../../config/gdtEnums";
import { CHANNEL_VALUE_KIND } from "../../data/telemetry/types";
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
	binding,
	onChange,
	numericOnly = false,
	label = "Topic",
	includeTopic,
}: {
	binding?: Binding;
	onChange: (binding: Binding | undefined) => void;
	numericOnly?: boolean;
	label?: string;
	includeTopic?: (name: string) => boolean;
}) {
	const [open, setOpen] = useState(false);
	const [topics, setTopics] = useState<readonly TopicInfo[]>(() =>
		getGdtTopicCatalog(),
	);
	const [topicName, setTopicName] = useState(binding?.topicName ?? "");
	const [manual, setManual] = useState(false);
	const [schema, setSchema] = useState<GdtSchema>(
		() => binding?.manualSchema ?? blankSchema(),
	);
	const [pathKey, setPathKey] = useState(
		binding ? JSON.stringify(binding.fieldPath) : "",
	);
	const [unit, setUnit] = useState(binding?.unit ?? "");
	const [error, setError] = useState("");

	useEffect(() => {
		if (!open) return;
		return subscribeToGdtTopicCatalog(setTopics);
	}, [open]);

	const selectableTopics = includeTopic
		? topics.filter(({ name }) => includeTopic(name))
		: topics;
	const selectedTopic = topics.find((topic) => topic.name === topicName);
	const activeSchema =
		selectedTopic && !manual
			? schemaFromDeclaration(selectedTopic.declaration)
			: schema;
	const fields = useMemo(
		() =>
			listSchemaFields(activeSchema).filter(
				(field) => !numericOnly || field.kind === CHANNEL_VALUE_KIND.Number,
			),
		[activeSchema, numericOnly],
	);
	const selectedField = fields.find((field) => field.pathKey === pathKey);

	/** Start edit. */
	function startEdit() {
		setTopicName(binding?.topicName ?? "");
		setManual(false);
		setSchema(binding?.manualSchema ?? blankSchema());
		setPathKey(binding ? JSON.stringify(binding.fieldPath) : "");
		setUnit(binding?.unit ?? "");
		setError("");
		setOpen(true);
	}

	/** Handles choose topic. */
	function chooseTopic(topic: TopicInfo) {
		setTopicName(topic.name);
		setManual(false);
		const nextSchema = schemaFromDeclaration(topic.declaration);
		setSchema(nextSchema);
		const available = listSchemaFields(nextSchema).filter(
			(field) => !numericOnly || field.kind === CHANNEL_VALUE_KIND.Number,
		);
		setPathKey(available[0]?.pathKey ?? "");
		setError("");
	}

	/** Handles save. */
	function save() {
		if (!topicName.trim()) {
			setError("Enter a topic name or choose a declared topic.");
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
										Select a topic and field, or enter a topic and schema
										manually.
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
										setManual(true);
										setPathKey("");
									}}
									placeholder="Exact topic name"
									list="gdt-topic-options"
								/>
								<datalist id="gdt-topic-options">
									{selectableTopics.map((topic) => (
										<option key={topic.name} value={topic.name} />
									))}
								</datalist>
							</label>
							<div className={styles.topicList} aria-label="Available topics">
								<strong>Declared topics</strong>
								{selectableTopics.length ? (
									selectableTopics.map((topic) => (
										<button
											className={
												topic.name === topicName && !manual
													? styles.topicSelected
													: ""
											}
											type="button"
											key={topic.name}
											onClick={() => chooseTopic(topic)}
										>
											<span>{topic.name}</span>
											<small>
												{topic.type} · {topic.mode}
											</small>
										</button>
									))
								) : (
									<p>No topics declared yet.</p>
								)}
							</div>
							<label className={styles.checkbox}>
								<input
									type="checkbox"
									checked={manual}
									onChange={(event) => {
										setManual(event.target.checked);
										setPathKey("");
										setError("");
									}}
								/>
								Enter a manual schema
							</label>
							{manual && <SchemaEditor schema={schema} onChange={setSchema} />}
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
