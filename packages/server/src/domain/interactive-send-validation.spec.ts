import { describe, expect, it } from "vitest";
import type { JsonObject } from "../db/index.ts";
import { GraphApiError } from "./graph-api-error.ts";
import { assertInteractiveLimits } from "./interactive-send-validation.ts";
import { metaTextLength } from "./text-length.ts";

/** Runs an assertion and hands back the {@link GraphApiError} it raised. */
function captureError(assertion: () => void): GraphApiError {
	try {
		assertion();
	} catch (error) {
		if (error instanceof GraphApiError) {
			return error;
		}

		throw error;
	}

	throw new Error("expected the assertion to reject the send");
}

function letters(count: number): string {
	return "a".repeat(count);
}

function replyButtons(...titles: string[]): JsonObject {
	return {
		type: "button",
		body: { text: "Pick one" },
		action: {
			buttons: titles.map((title, index) => ({ type: "reply", reply: { id: `b${String(index)}`, title } })),
		},
	};
}

function list(row: JsonObject): JsonObject {
	return {
		type: "list",
		body: { text: "Pick one" },
		action: { button: "Open", sections: [{ title: "Section", rows: [{ id: "r1", ...row }] }] },
	};
}

const FAMILY = "\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}";
const THUMBS_UP_MEDIUM = "\u{1F44D}\u{1F3FD}";
const FLAG_IL = "\u{1F1EE}\u{1F1F1}";
const GRINNING = "\u{1F600}";
const KEYCAP_ONE = "1\u{FE0F}\u{20E3}";
/** Bet with a dagesh: one letter on screen, two code points. */
const BET_DAGESH = "\u{05D1}\u{05BC}";
/** Bet with a dagesh and a sheva: one letter on screen, three code points. */
const BET_DAGESH_SHEVA = "\u{05D1}\u{05BC}\u{05B0}";

describe("metaTextLength", () => {
	it.each([
		["plain letters, one each", letters(5), 5],
		["an emoji sequence, whatever its code points", FAMILY, 1],
		["an emoji with a skin tone", THUMBS_UP_MEDIUM, 1],
		["a flag", FLAG_IL, 1],
		["an emoji outside the BMP, which is two UTF-16 units", GRINNING, 1],
		["a keycap", KEYCAP_ONE, 1],
		["a keycap without its variation selector", "#\u{20E3}", 1],
		["digits, # and * on their own, one each", "12#*", 4],
		["a Hebrew letter with a dagesh, one per mark", BET_DAGESH, 2],
		["a Hebrew letter with a dagesh and a sheva", BET_DAGESH_SHEVA, 3],
	])("counts %s", (_label, text, expected) => {
		expect(metaTextLength(text)).toBe(expected);
	});
});

describe("assertInteractiveLimits", () => {
	describe("reply buttons", () => {
		it("accepts the limits exactly", () => {
			expect(() => {
				assertInteractiveLimits({
					...replyButtons(letters(20), letters(20), letters(20)),
					body: { text: letters(1024) },
				});
			}).not.toThrow();
		});

		it("reproduces the captured 131009 for a title over 20", () => {
			const error = captureError(() => {
				assertInteractiveLimits(replyButtons(letters(21)));
			});

			expect(error).toMatchObject({
				code: 131_009,
				subcode: undefined,
				httpStatus: 400,
				message: "(#131009) Parameter value is not valid",
				details: "Button title length invalid. Min length: 1, Max length: 20",
			});
		});

		it("reproduces the captured 131009 for a fourth button", () => {
			const error = captureError(() => {
				assertInteractiveLimits(replyButtons("A", "B", "C", "D"));
			});

			expect(error.details).toBe("Invalid buttons count. Min allowed buttons: 1, Max allowed buttons: 3");
		});

		it("reproduces the captured 131009 for a body over 1024", () => {
			const error = captureError(() => {
				assertInteractiveLimits({ ...replyButtons("Yes"), body: { text: letters(1025) } });
			});

			expect(error.details).toBe("Body text length invalid. Min length: 1, Max length: 1024");
		});

		it("counts an emoji sequence in a title as one, as Meta did", () => {
			expect(() => {
				assertInteractiveLimits(replyButtons(letters(19) + FAMILY));
			}).not.toThrow();

			expect(() => {
				assertInteractiveLimits(replyButtons(letters(20) + FAMILY));
			}).toThrow(GraphApiError);
		});
	});

	describe("list rows", () => {
		it("accepts a title of 24 and a description of 72", () => {
			expect(() => {
				assertInteractiveLimits(list({ title: letters(24), description: letters(72) }));
			}).not.toThrow();
		});

		it("reproduces the captured 131009 for a row title over 24", () => {
			const error = captureError(() => {
				assertInteractiveLimits(list({ title: letters(25) }));
			});

			expect(error).toMatchObject({
				code: 131_009,
				message: "(#131009) Parameter value is not valid",
				details: "Row title is too long. Max length is 24",
			});
		});

		it("reproduces the captured 131009 for a row description over 72", () => {
			const error = captureError(() => {
				assertInteractiveLimits(list({ title: "Row", description: letters(73) }));
			});

			expect(error.details).toBe("Row description is too long. Max length is 72");
		});

		it.each([
			["23 letters and a family emoji", letters(23) + FAMILY, true],
			["24 letters and a family emoji", letters(24) + FAMILY, false],
			["23 letters and a thumb with a skin tone", letters(23) + THUMBS_UP_MEDIUM, true],
			["23 letters and a flag", letters(23) + FLAG_IL, true],
			["24 smileys, 48 UTF-16 units", GRINNING.repeat(24), true],
			["12 letters with a dagesh, 24 code points", BET_DAGESH.repeat(12), true],
			["13 letters with a dagesh, 26 code points", BET_DAGESH.repeat(13), false],
			["24 letters with a dagesh and a sheva, 72 code points", BET_DAGESH_SHEVA.repeat(24), false],
		])("treats a row title of %s the way Meta did", (_label, title, accepted) => {
			const check = () => {
				assertInteractiveLimits(list({ title }));
			};

			if (accepted) {
				expect(check).not.toThrow();
			} else {
				expect(check).toThrow(GraphApiError);
			}
		});
	});

	it("counts a keycap in a row title as one emoji", () => {
		expect(() => {
			assertInteractiveLimits(list({ title: letters(23) + KEYCAP_ONE }));
		}).not.toThrow();

		expect(() => {
			assertInteractiveLimits(list({ title: letters(24) + KEYCAP_ONE }));
		}).toThrow(GraphApiError);
	});

	it("leaves a type it has no captured limit for alone", () => {
		expect(() => {
			assertInteractiveLimits({
				type: "cta_url",
				body: { text: letters(2000) },
				action: { name: "cta_url", parameters: { display_text: letters(40), url: "https://example.com" } },
			});
		}).not.toThrow();
	});

	it("leaves a malformed payload to Meta's other checks rather than crashing", () => {
		expect(() => {
			assertInteractiveLimits({ type: "button", action: { buttons: "nope" } });
		}).not.toThrow();

		expect(() => {
			assertInteractiveLimits({ type: "list", action: { sections: [null, { rows: [7] }] } });
		}).not.toThrow();
	});
});
