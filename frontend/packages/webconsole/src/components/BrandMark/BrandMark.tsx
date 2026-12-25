import { BRAND_MARK_SRC } from "../../config/branding";

/** Image shared by dashboard branding surfaces. */
export function BrandMark() {
	return (
		<img
			className="block size-full object-contain"
			src={BRAND_MARK_SRC}
			alt=""
			draggable={false}
		/>
	);
}
