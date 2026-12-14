import { useId, type ReactNode } from "react";
import { BrandMark } from "../../components/BrandMark/BrandMark";
import styles from "./EntryScreen.module.css";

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
		<main className={`entry-screen ${styles.page}`}>
			<div className={styles.center}>
				<div className={styles.brand}>
					<span className={styles.brandMark} aria-hidden="true">
						<BrandMark />
					</span>
					<div className={styles.brandText}>
						<strong>NILE CONSOLE</strong>
						<span>{context}</span>
					</div>
				</div>
				<section className={styles.card} aria-labelledby={titleId}>
					<div className={styles.cardHeading}>
						<p className={styles.eyebrow}>{eyebrow}</p>
						<h1 id={titleId}>{title}</h1>
						<p className={styles.description}>{description}</p>
					</div>
					{children}
				</section>
				<p className={styles.footer}>{footer}</p>
			</div>
		</main>
	);
}
