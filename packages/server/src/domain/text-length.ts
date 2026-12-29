/**
 * The two ways Meta was seen counting characters on a send (SPEC §2). Neither is UTF-16 units,
 * which is what `String.prototype.length` gives.
 */

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** U+20E3 is the keycap: its base is a plain digit, `#` or `*`, which neither property matches. */
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|^[\d#*]\u{FE0F}?\u{20E3}/u;

/**
 * Code points: how a filled template body is measured (captured). A family emoji sequence
 * counts each of its parts; a character outside the BMP counts once.
 */
export function codePointLength(text: string): number {
	// Splitting an emoji sequence into its code points is the point: that is what Meta counts.
	// eslint-disable-next-line @typescript-eslint/no-misused-spread
	return [...text].length;
}

/**
 * How the interactive limits are measured (captured): an emoji — a family sequence, a skin
 * tone, a flag — is one, and anything else is its code points, so a Hebrew letter with a dagesh
 * is two. Plain graphemes would count that letter as one, and Meta did not. A keycap (`1` with
 * U+20E3) counts as the emoji it is; that one is inferred.
 */
export function metaTextLength(text: string): number {
	let length = 0;

	for (const { segment } of graphemes.segment(text)) {
		length += EMOJI.test(segment) ? 1 : codePointLength(segment);
	}

	return length;
}
