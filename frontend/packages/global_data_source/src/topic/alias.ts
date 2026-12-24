import { err, ok, type Result } from "neverthrow";
import { DataTypes, type DataTypes_t } from "../literals.ts";

export const IdentActiveValue = "active";
export const IdentType = {
	name: "string",
	index: "number",
} as const;
type IdentType_t = (typeof IdentType)[keyof typeof IdentType];

/**
 * A Level in the URI Alias
 *
 * @field identifier - identifier of the level
 * @field possibly_undefined - can the alias value be undefined / NULL
 * @field type - the underlying type of the alias if it's strongly typed
 */
export class AliasLevel {
	private static readonly COMPONENT_REGEX = /([?:])/g;

	/**
	 * Creates a new URI alias level. See {@link AliasLevel}
	 */
	public constructor(
		public ident_type: IdentType_t,
		public ident: string | number,
		public possibly_undefined = false,
		public type?: DataTypes_t,
	) {}

	/**
	 * Convert this Alias into a string URI component  
	 *
	 * @returns the Alias URI component
	 */
	public encode_component(): string {
		return (
			(this.possibly_undefined ? "?" : "") +
			encodeURIComponent(this.ident) +
			(this.type ? ":" + encodeURIComponent(this.type) : "")
		);
	}

	/**
	 * This is the same as calling {@link encode_component()}
	 */
	public toString(): string {
		return this.encode_component();
	}

	/**
	 * Create an level from a component string
	 *
	 * A component string is any text in between 2 (/ or @)s.
	 *
	 * @param comp the string URI component
	 * @returns Ok if successfully parsed, err if syntax error / failure to parse
	 */
	public static from_component(
		ident_type: IdentType_t,
		comp: string,
	): Result<AliasLevel, string> {
		const split = comp.split(AliasLevel.COMPONENT_REGEX);

		// skip the first empty string that can be generated from split
		let idx = split[0] == "" && split.length > 0 ? 1 : 0;

		if (0 >= split.length)
			return err(`Alias Syntax Error: Component ${comp} is empty.`);
		if (split.length - idx > 4)
			return err(
				`Alias Syntax Error: Component ${comp} has too many specifiers (3 MAX, Got ${split.length}).`,
			);

		// parse possibly undefined
		let possibly_undefined = false;
		if (split[idx] == "?") {
			idx += 1;
			possibly_undefined = true;
		}

		// parse ident
		if (split.length <= idx)
			return err(`Component ${comp} does not have an identifier.`);
		if (split[idx] == "")
			return err(`Component ${comp} uses an empty named identifier.`);

		let ident;
		if (ident_type == IdentType.index) {
			if (split[idx] == IdentActiveValue) {
				ident = IdentActiveValue;
			} else {
				ident = Number(split[idx]);
				if (!Number.isInteger(ident))
					return err(
						`Component ${comp} uses a non integer index identifier: ${split[idx]}.`,
					);
			}
		} else {
			ident = decodeURIComponent(split[idx]!);
		}
		idx += 1;

		// parse type
		let type = undefined;
		if (split[idx] == ":") {
			idx += 1;
			if (split.length <= idx)
				return err(`Component ${comp} has : but no type.`);
			const tmp = decodeURIComponent(split[idx]!);
			idx += 1;

			if (!(Object.values(DataTypes) as string[]).includes(tmp))
				return err(`Component ${comp} has undefined type: ${tmp}.`);
			type = tmp as DataTypes_t;
		}

		// idx should match length if correctly parsed
		if (idx != split.length) {
			return err(`Component ${comp} has extra specifiers.`);
		}

		return ok(new AliasLevel(ident_type, ident, possibly_undefined, type));
	}
}

/**
 * A full Topic URI Alias, representing a topic/field
 */
export class Alias extends Array<AliasLevel> {
	/**
	 * Creates a new Alias from a URI
	 *
	 * @param uri the alias URI string
	 * @returns Ok if successfully parsed, Err if not
	 */
	public static from_uri(uri: string): Result<Alias, string> {
		const comps = uri.split(/([/@])/g);

		// skip the first empty string that can be generated from split
		let idx = comps[0] == "" && comps.length > 0 ? 1 : 0;

		// skip ending slash
		const end =
			comps[comps.length - 1] == "" && comps[comps.length - 2] == "/"
				? comps.length - 2
				: comps.length;

		if (idx >= end) return err("Alias Syntax Error: Empty Alias");

		const alias = new Alias();
		let separator: string | undefined = "/";
		let component: string | undefined;
		// add the beginning slash if it's missing
		if (comps[idx] != "/") {
			component = comps[idx]!;
			idx -= 1;
		} else {
			component = comps[idx + 1]!;
		}

		while (idx < end) {
			if (separator == undefined || component == undefined)
				return err("Alias Syntax Error: Empty Component");

			const error = AliasLevel.from_component(
				separator === "/" ? IdentType.name : IdentType.index,
				component,
			).match(
				(level) => {
					alias.push(level);
				},
				(e) => `Alias Syntax Error: ${e}`,
			);

			if (error !== undefined) return err(error);

			idx += 2;
			separator = comps[idx];
			component = comps[idx + 1];
		}

		return ok(alias);
	}

	/**
	 * Convert this Alias to URI form
	 *
	 * @returns the alias URI
	 */
	public to_uri(): string {
		// undefined should never end up in the final output uri
		const comps = Array(this.length).fill(undefined);
		this.map((v, i) => {
			comps[i] =
				(v.ident_type == IdentType.name ? "/" : "@") + v.encode_component();
		});
		return comps.join("");
	}
}
