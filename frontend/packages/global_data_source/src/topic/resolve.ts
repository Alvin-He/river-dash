import { type Result } from "neverthrow";
import type { Any } from "../types/typed_data.ts";
import type { AliasLevel } from "./alias.ts";
import type { Topic } from "./topic.ts";

/**
 * A type that can resolve an alias level
 */
export interface AliasResolver {
	/**
	 * Resolve one alias level
	 *
	 * @param topic the topic for this alias
	 * @param level the current alias level
	 * @returns Ok Type for resolved type, Err if unable to resolve
	 *
	 * The resolved value will be set as the topic's reference value
	 */
	resolve(topic: Topic, level: AliasLevel): Result<Any, string>;
}
