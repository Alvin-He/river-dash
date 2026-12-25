import { useId, type ReactNode } from "react";
import { BrandMark } from "../../components/BrandMark/BrandMark";

interface EntryScreenProps {
	context: string;
	eyebrow: string;
	title: string;
	description: string;
	footer: string;
	children: ReactNode;
}

/** Shared visual shell for operator entry and remote viewer sign-in. */
export function EntryScreen({
	context,
	eyebrow,
	title,
	description,
	footer,
	children,
}: EntryScreenProps) {
	const titleId = useId();
	return (
		<main className="entry-screen grid min-h-svh w-full place-items-center bg-console-canvas px-5 py-12 text-left text-console-text-primary max-[480px]:px-4 max-[480px]:py-8">
			<div className="w-full max-w-[440px]">
				<div className="mb-8 flex items-center gap-3">
					<span className="block size-[50px] shrink-0" aria-hidden="true">
						<BrandMark />
					</span>
					<div className="flex flex-col gap-[3px]">
						<strong className="text-[14px] tracking-[0.075em]">
							NILE CONSOLE
						</strong>
						<span className="text-[10px] tracking-[0.12em] text-console-text-muted">
							{context}
						</span>
					</div>
				</div>
				<section
					className="rounded-[10px] border border-console-border bg-console-panel p-[34px] shadow-[0_14px_48px_rgb(0_0_0_/_18%)] max-[480px]:px-[21px] max-[480px]:py-[25px]"
					aria-labelledby={titleId}
				>
					<div className="mb-7">
						<p className="mb-2.5 text-console-caption font-bold tracking-[0.11em] text-console-accent">
							{eyebrow}
						</p>
						<h1
							id={titleId}
							className="m-0 mb-[9px] text-[30px] leading-[1.2] font-[650] tracking-[-0.7px] text-console-text-primary"
						>
							{title}
						</h1>
						<p className="text-console-heading leading-[1.55] text-console-text-secondary">
							{description}
						</p>
					</div>
					{children}
				</section>
				<p className="mt-6 text-center text-console-caption text-console-text-muted">
					{footer}
				</p>
			</div>
		</main>
	);
}
