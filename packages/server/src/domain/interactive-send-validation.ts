import type { JsonObject } from "../db/index.ts";
import { asJsonObject, objectAt } from "./json-object.ts";
import { parameterValueInvalidError } from "./meta-errors.ts";
import { metaTextLength } from "./text-length.ts";

/**
 * The length and count limits Meta enforces on an `interactive` send (SPEC §2.5).
 *
 * Only the limits whose answer was captured are checked, each with Meta's own `details`;
 * everything else in the payload stays unchecked, for the reason `send-message-request.ts`
 * gives. Which limit a payload breaking several of them is told about first is inferred.
 */

const BUTTON_BODY_MAX = 1024;
const BUTTONS_MAX = 3;
const BUTTON_TITLE_MAX = 20;
const ROW_TITLE_MAX = 24;
const ROW_DESCRIPTION_MAX = 72;

function textAt(value: JsonObject | undefined, key: string): string | undefined {
	const field = value?.[key];

	return typeof field === "string" ? field : undefined;
}

function objectsIn(value: unknown): JsonObject[] {
	if (!Array.isArray(value)) {
		return [];
	}

	return value.map(item => asJsonObject(item)).filter(item => item !== undefined);
}

function isOver(text: string | undefined, max: number): boolean {
	return text !== undefined && metaTextLength(text) > max;
}

function assertReplyButtons(interactive: JsonObject): void {
	if (isOver(textAt(objectAt(interactive, "body"), "text"), BUTTON_BODY_MAX)) {
		throw parameterValueInvalidError(`Body text length invalid. Min length: 1, Max length: ${String(BUTTON_BODY_MAX)}`);
	}

	const action = objectAt(interactive, "action");
	const buttons = Array.isArray(action?.["buttons"]) ? action["buttons"] : undefined;

	if (buttons !== undefined && buttons.length > BUTTONS_MAX) {
		throw parameterValueInvalidError(
			`Invalid buttons count. Min allowed buttons: 1, Max allowed buttons: ${String(BUTTONS_MAX)}`,
		);
	}

	for (const button of objectsIn(buttons)) {
		if (isOver(textAt(objectAt(button, "reply"), "title"), BUTTON_TITLE_MAX)) {
			throw parameterValueInvalidError(
				`Button title length invalid. Min length: 1, Max length: ${String(BUTTON_TITLE_MAX)}`,
			);
		}
	}
}

function assertListRows(interactive: JsonObject): void {
	const sections = objectsIn(objectAt(interactive, "action")?.["sections"]);
	const rows = sections.flatMap(section => objectsIn(section["rows"]));

	for (const row of rows) {
		if (isOver(textAt(row, "title"), ROW_TITLE_MAX)) {
			throw parameterValueInvalidError(`Row title is too long. Max length is ${String(ROW_TITLE_MAX)}`);
		}

		if (isOver(textAt(row, "description"), ROW_DESCRIPTION_MAX)) {
			throw parameterValueInvalidError(`Row description is too long. Max length is ${String(ROW_DESCRIPTION_MAX)}`);
		}
	}
}

/**
 * Checks a reply-button or list message against the limits Meta answered with 131009: a body
 * over 1024, more than three buttons, a button title over 20, a row title over 24 and a row
 * description over 72. Other interactive types, and fields of the wrong shape, pass untouched.
 */
export function assertInteractiveLimits(interactive: JsonObject): void {
	const type = textAt(interactive, "type");

	if (type === "button") {
		assertReplyButtons(interactive);
	} else if (type === "list") {
		assertListRows(interactive);
	}
}
