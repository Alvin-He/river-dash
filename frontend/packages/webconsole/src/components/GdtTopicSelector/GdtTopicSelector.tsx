import { useEffect, useState, type JSX } from "react";
import { createPortal } from "react-dom";
import {
	EventTopicDeclared,
	type GlobalDataTable,
} from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { type GdtTopicBinding as Binding } from "../../data/gdt/gdtBinding";
import styles from "./GdtTopicSelector.module.css";
import { Alias } from "@river-dash/global-data-source/topic/alias";

function GdtTopicList({
	table,
	onSelected,
}: {
	table: GlobalDataTable<Transport>;
	onSelected: (alias: Alias) => void;
}): JSX.Element {
	const [aliases, setAliases] = useState(table.get_all_aliases());

	useEffect(() => {
		return EventTopicDeclared.add_listener_to(table, () => {
			setAliases(table.get_all_aliases() as unknown as Alias[]);
		});
	}, [table]);

	console.log(aliases);

	return (
		<div>
			{aliases.map((alias) => (
				<div key={alias.to_uri()}>
					<p>{alias.at(-1)?.type ?? "Unknown"}</p>

					<button
						type="button"
						className={styles.bindingButton}
						onClick={() => onSelected(alias)}
					>
						<p>{alias.to_uri()}</p>
					</button>
				</div>
			))}
		</div>
	);
}

/** Renders the GdtTopicSelector component. */
export function GdtTopicSelector({
	table,
	binding,
	setBinding,
}: {
	table: GlobalDataTable<Transport>;
	binding: Binding | undefined;
	setBinding: (binding: Binding | undefined) => void;
}) {
	const [isOpen, setIsOpen] = useState(false);
	const [error, setError] = useState("");
	const [workingBinding, setWorkingBinding] = useState({
		topic: binding?.topic,
		topic_alias: binding?.topic_alias ?? "",
		unit: binding?.unit ?? "",
	});

	/** Enable the floating portal */
	function startEdit() {
		setWorkingBinding({
			topic: binding?.topic,
			topic_alias: binding?.topic_alias ?? "",
			unit: binding?.unit ?? "",
		});
		setError("");
		setIsOpen(true);
	}

	/** Checks weather or not the entered topic exists */
	function validate(): boolean {
		if (workingBinding.topic_alias == undefined) return false;

		Alias.from_uri(workingBinding.topic_alias)
			.andThen((a) => table.resolve_alias(a))
			.match(
				(t) => {
					workingBinding.topic = t;

					if (t == undefined) setError("Topic not found");
				},
				(e) => setError(e),
			);

		return error == "";
	}

	/** Handles save. */
	function save() {
		if (!validate()) return;

		setBinding(workingBinding);
		setIsOpen(false);
	}

	return (
		<>
			<button
				type="button"
				className={styles.bindingButton}
				onClick={startEdit}
				title={`Topic: ${binding?.topic_alias}`}
			>
				<span className={styles.bindingLabel}>Topic</span>
				<span className={styles.bindingValue}>{binding?.topic_alias}</span>
			</button>
			{isOpen &&
				createPortal(
					<div
						className={styles.backdrop}
						role="presentation"
						onMouseDown={(event) => {
							if (event.target === event.currentTarget) setIsOpen(false);
						}}
					>
						<section className={styles.dialog} role="dialog" aria-modal="true">
							<header className={styles.heading}>
								<div>
									<strong>Configure Topic</strong>
								</div>
								<button
									type="button"
									aria-label="Close topic picker"
									onClick={() => setIsOpen(false)}
								>
									×
								</button>
							</header>
							<label className={styles.topicName}>
								Topic Alias or Name
								<input
									value={workingBinding.topic_alias}
									onChange={(event) => {
										setWorkingBinding({
											...workingBinding,
											topic_alias: event.target.value,
										});
									}}
									placeholder="/your/topic/uri/here"
								/>
							</label>
							<label>
								<p>Existing Topics</p>
								<GdtTopicList
									table={table}
									onSelected={(a) => {
										table.resolve_alias(a).match(
											(t) =>
												setBinding({
													...workingBinding,
													topic: t,
													topic_alias: a.to_uri(),
												}),
											(e) => setError(e),
										);
									}}
								></GdtTopicList>
							</label>
							<label className={styles.fieldSelect}>
								Unit (optional)
								<input
									value={workingBinding.unit}
									maxLength={24}
									onChange={(event) =>
										setBinding({
											...workingBinding,
											unit: event.target.value,
										})
									}
									placeholder="e.g. kPa"
								/>
							</label>
							{error && (
								<p className={styles.error} role="alert">
									{error}
								</p>
							)}
							{/* Bottom actions */}
							<footer>
								{workingBinding.topic_alias.length > 0 && (
									<button
										type="button"
										onClick={() => {
											setBinding({
												topic: undefined,
												topic_alias: "",
												unit: "",
											});
											setIsOpen(false);
										}}
									>
										Clear
									</button>
								)}
								<span />
								<button type="button" onClick={() => validate()}>
									Validate
								</button>
								<button type="button" onClick={() => setIsOpen(false)}>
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
