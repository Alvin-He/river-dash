import { useEffect, useState, type JSX } from "react";
import { createPortal } from "react-dom";
import {
	EventTopicDeclared,
	type GlobalDataTable,
} from "@river-dash/global-data-source";
import type { Transport } from "@river-dash/global-data-source/network_stream";
import { type GdtTopicBinding as Binding } from "../../data/gdt/gdtBinding";
import { Alias } from "@river-dash/global-data-source/topic/alias";

const bindingButtonClass =
	"flex min-w-0 flex-col items-start gap-[2px] rounded-[5px] border border-console-border bg-console-sidebar px-2 py-[5px] text-left text-console-text-secondary cursor-pointer hover:border-console-accent hover:bg-console-raised hover:text-console-text-primary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2";
const dialogButtonClass =
	"justify-self-start rounded-[5px] border border-console-border bg-console-raised px-[9px] py-[6px] text-console-text-secondary cursor-pointer hover:border-console-accent hover:text-console-text-primary focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2";
const dialogInputClass =
	"min-w-0 rounded-[5px] border border-console-border bg-console-raised px-[9px] py-[7px] text-console-text-primary scheme-dark hover:border-console-accent focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2";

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
		<div className="grid gap-1">
			{aliases.map((alias) => (
				<div className="grid gap-[3px]" key={alias.to_uri()}>
					<p className="m-0 text-console-caption text-console-text-muted">
						{alias.at(-1)?.type ?? "Unknown"}
					</p>

					<button
						type="button"
						className={bindingButtonClass}
						onClick={() => onSelected(alias)}
					>
						<p className="m-0 max-w-full overflow-hidden text-xs text-ellipsis whitespace-nowrap text-console-text-primary">
							{alias.to_uri()}
						</p>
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
				className={bindingButtonClass}
				onClick={startEdit}
				title={`Topic: ${binding?.topic_alias}`}
			>
				<span className="text-[10px] text-console-text-muted uppercase">
					Topic
				</span>
				<span className="max-w-full overflow-hidden text-xs text-ellipsis whitespace-nowrap text-console-text-primary">
					{binding?.topic_alias}
				</span>
			</button>
			{isOpen &&
				createPortal(
					<div
						className="fixed inset-0 z-[1100] grid place-items-center bg-black/70 p-5"
						role="presentation"
						onMouseDown={(event) => {
							if (event.target === event.currentTarget) setIsOpen(false);
						}}
					>
						<section
							className="flex max-h-[min(85vh,900px)] w-[min(680px,100%)] flex-col gap-[14px] overflow-auto rounded-[10px] border border-console-border bg-console-panel p-[18px] text-console-text-primary shadow-[0_24px_60px_rgb(0_0_0_/_38%)]"
							role="dialog"
							aria-modal="true"
						>
							<header className="flex justify-between gap-4">
								<div>
									<strong>Configure Topic</strong>
								</div>
								<button
									type="button"
									className="self-start rounded bg-transparent text-[23px] text-console-text-primary cursor-pointer hover:bg-console-raised focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2"
									aria-label="Close topic picker"
									onClick={() => setIsOpen(false)}
								>
									×
								</button>
							</header>
							<label className="grid gap-[5px] text-xs text-console-text-secondary">
								Topic Alias or Name
								<input
									className={dialogInputClass}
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
							<label className="grid gap-[5px] text-xs text-console-text-secondary">
								<p className="m-0">Existing Topics</p>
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
							<label className="grid gap-[5px] text-xs text-console-text-secondary">
								Unit (optional)
								<input
									className={dialogInputClass}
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
								<p className="m-0 text-xs text-console-error" role="alert">
									{error}
								</p>
							)}
							{/* Bottom actions */}
							<footer className="flex items-center gap-2">
								{workingBinding.topic_alias.length > 0 && (
									<button
										type="button"
										className={dialogButtonClass}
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
								<span className="flex-1" />
								<button
									className={dialogButtonClass}
									type="button"
									onClick={() => validate()}
								>
									Validate
								</button>
								<button
									className={dialogButtonClass}
									type="button"
									onClick={() => setIsOpen(false)}
								>
									Cancel
								</button>
								<button
									className="justify-self-start rounded-[5px] border border-console-accent bg-console-accent px-[9px] py-[6px] text-console-canvas cursor-pointer hover:brightness-110 focus-visible:outline-2 focus-visible:outline-console-accent focus-visible:outline-offset-2"
									type="button"
									onClick={save}
								>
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
