import type { Result } from "neverthrow";
import type { Any } from "../types/typed_data.ts";
import type { Alias, AliasLevel } from "./alias.ts";

export function resolve_alias(root_resolver: AliasResolver, alias: Alias) {
	let i;
	for (i = 0; i < alias.length; i++) {
		if (
			!root_resolver.resolve(alias[i]!).match(
				(t) => {
					root_resolver = t;
					return true;
				},
				(_) => false,
			)
		)
			break;
	}
}

/**
 * A type that can resolve an alias level
 */
export interface AliasResolver {
	/**
	 * Resolve one alias level
	 *
	 * @param level the current alias level
	 * @returns Ok Type for resolved type, Err if unable to resolve
	 */
	resolve(level: AliasLevel): Result<Any, string>;
}
