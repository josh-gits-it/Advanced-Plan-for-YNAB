import { afterEach, describe, expect, it } from 'vitest';
import {
	adjustMonthStr,
	cleanPayeeName,
	clearParseCategoryNoteCache,
	evaluateMathExpression,
	formatCategoryNote,
	formatCurrency,
	formatCurrencyWithSymbol,
	generateContinuousMonths,
	getCustomTargetSignature,
	getGroupBudgetStatus,
	getGroupCompanionSettings,
	getParseCategoryNoteCacheSize,
	getPreviousMonthStr,
	getTrailing12Months,
	parseCategoryNote,
	parseSavedTargetSnapshot,
	safeEvaluate,
	serializeSavedTargetSnapshot,
	setCurrencyFormat,
	snapshotCategoryTarget,
	stripGroupTargetSettings,
	type YnabCurrencyFormat
} from './utils';

const USD_FORMAT: YnabCurrencyFormat = {
	iso_code: 'USD',
	example_format: '123,456.78',
	decimal_digits: 2,
	decimal_separator: '.',
	symbol_first: true,
	group_separator: ',',
	currency_symbol: '$',
	display_symbol: true
};

const EUR_FORMAT: YnabCurrencyFormat = {
	iso_code: 'EUR',
	example_format: '123.456,78',
	decimal_digits: 2,
	decimal_separator: ',',
	symbol_first: false,
	group_separator: '.',
	currency_symbol: '€',
	display_symbol: true
};

const CHF_FORMAT: YnabCurrencyFormat = {
	iso_code: 'CHF',
	example_format: "123'456.78",
	decimal_digits: 2,
	decimal_separator: '.',
	symbol_first: true,
	group_separator: "'",
	currency_symbol: 'CHF',
	display_symbol: true
};

const JPY_FORMAT: YnabCurrencyFormat = {
	iso_code: 'JPY',
	example_format: '123,456',
	decimal_digits: 0,
	decimal_separator: '.',
	symbol_first: true,
	group_separator: ',',
	currency_symbol: '¥',
	display_symbol: true
};

afterEach(() => {
	setCurrencyFormat(USD_FORMAT);
});

describe('safeEvaluate and evaluateMathExpression', () => {
	it('evaluates arithmetic with operator precedence, parentheses, and unary signs', () => {
		expect(safeEvaluate('2+3*4')).toBe(14);
		expect(safeEvaluate('(2+3)*4')).toBe(20);
		expect(safeEvaluate('-10+25.5')).toBe(15.5);
		expect(safeEvaluate('+5*2')).toBe(10);
		expect(safeEvaluate('100/4-5')).toBe(20);
	});

	it('throws on division by zero and malformed input in safeEvaluate', () => {
		expect(() => safeEvaluate('10/0')).toThrow('Division by zero');
		expect(() => safeEvaluate('10+abc')).toThrow();
		expect(() => safeEvaluate('10 20')).toThrow();
	});

	it('evaluates expressions with USD currency symbols, thousands separators, and trailing operators', () => {
		setCurrencyFormat(USD_FORMAT);
		expect(evaluateMathExpression('$1,234.56 + $100.44')).toBeCloseTo(1335, 10);
		expect(evaluateMathExpression('100.00 +')).toBe(100);
		expect(evaluateMathExpression('50 * 2 -')).toBe(100);
		expect(evaluateMathExpression('10 / 0')).toBeNaN();
		expect(evaluateMathExpression('')).toBeNull();
		expect(evaluateMathExpression('abc')).toBeNull();
		expect(evaluateMathExpression('+++')).toBeNull();
	});

	it('handles European comma-decimal and dot-thousands formats', () => {
		setCurrencyFormat(EUR_FORMAT);
		expect(evaluateMathExpression('1.234,56 + 100,44')).toBeCloseTo(1335, 10);
		expect(evaluateMathExpression('€1.000,50 * 2')).toBeCloseTo(2001, 10);
		// Multi-dot thousands without comma
		expect(evaluateMathExpression('1.000.000')).toBe(1000000);
		// Single dot JS float string preserved when decimal_digits > 0
		expect(evaluateMathExpression('150.50')).toBe(150.5);
	});

	it('strips dot group separators when comma-decimal locale has 0 decimal digits', () => {
		setCurrencyFormat({
			...EUR_FORMAT,
			decimal_digits: 0
		});
		expect(evaluateMathExpression('1.500 + 500')).toBe(2000);
	});

	it('handles custom apostrophe group separators (CHF)', () => {
		setCurrencyFormat(CHF_FORMAT);
		expect(evaluateMathExpression("CHF 1'250.50 + 49.50")).toBeCloseTo(1300, 10);
	});

	it('defensively handles numeric, null, and undefined inputs without throwing', () => {
		setCurrencyFormat(USD_FORMAT);
		expect(evaluateMathExpression(0)).toBe(0);
		expect(evaluateMathExpression(250)).toBe(250);
		expect(evaluateMathExpression(150.75)).toBe(150.75);
		expect(evaluateMathExpression(-42.5)).toBe(-42.5);
		expect(evaluateMathExpression(NaN)).toBeNull();
		expect(evaluateMathExpression(Infinity)).toBeNull();
		expect(evaluateMathExpression(null)).toBeNull();
		expect(evaluateMathExpression(undefined)).toBeNull();

		// Numeric floats remain exact even under comma-decimal 0-digit locales
		setCurrencyFormat({ ...EUR_FORMAT, decimal_digits: 0 });
		expect(evaluateMathExpression(150.5)).toBe(150.5);
	});
});

describe('currency formatting and sign placement', () => {
	it('formats USD with prefix symbol and leading minus sign before symbol', () => {
		setCurrencyFormat(USD_FORMAT);
		expect(formatCurrency(1234.5)).toBe('1,234.50');
		expect(formatCurrency(-1234.5)).toBe('-1,234.50');
		expect(formatCurrency(-0.001)).toBe('0.00');
		expect(formatCurrency('100 + 25')).toBe('125.00');
		expect(formatCurrency(null)).toBe('0.00');
		expect(formatCurrencyWithSymbol(1234.5)).toBe('$1,234.50');
		expect(formatCurrencyWithSymbol(-1234.5)).toBe('-$1,234.50');
		expect(formatCurrencyWithSymbol(-0.004)).toBe('$0.00');
	});

	it('formats EUR with suffix symbol and leading minus sign', () => {
		setCurrencyFormat(EUR_FORMAT);
		expect(formatCurrency(1234.5)).toBe('1.234,50');
		expect(formatCurrencyWithSymbol(1234.5)).toBe('1.234,50€');
		expect(formatCurrencyWithSymbol(-1234.5)).toBe('-1.234,50€');
	});

	it('respects display_symbol: false and 0 decimal digits (JPY)', () => {
		setCurrencyFormat({ ...USD_FORMAT, display_symbol: false });
		expect(formatCurrencyWithSymbol(42.1)).toBe('42.10');
		expect(formatCurrencyWithSymbol(-42.1)).toBe('-42.10');

		setCurrencyFormat(JPY_FORMAT);
		expect(formatCurrencyWithSymbol(1500)).toBe('¥1,500');
		expect(formatCurrencyWithSymbol(-1500)).toBe('-¥1,500');
		expect(formatCurrencyWithSymbol(-0.4)).toBe('¥0');
	});

	it('clamps out-of-range or NaN decimal_digits and coerces malformed format fields safely', () => {
		setCurrencyFormat({ ...USD_FORMAT, decimal_digits: -5 });
		expect(formatCurrency(1234.56)).toBe('1,235');

		setCurrencyFormat({ ...USD_FORMAT, decimal_digits: 99 });
		expect(formatCurrency(1.5)).toBe('1.50000000');

		setCurrencyFormat({ ...USD_FORMAT, decimal_digits: 2.9 });
		expect(formatCurrency(12.345)).toBe('12.35');

		setCurrencyFormat({ ...USD_FORMAT, decimal_digits: NaN });
		expect(formatCurrency(12.3)).toBe('12.30');

		setCurrencyFormat({
			...USD_FORMAT,
			decimal_digits: Infinity,
			currency_symbol: 99 as unknown as string,
			decimal_separator: '' as string,
			group_separator: null as unknown as string
		});
		expect(formatCurrency(1234.5)).toBe('1,234.50');
		expect(formatCurrencyWithSymbol(1234.5)).toBe('991,234.50');

		// Invalid JSON string falls back to default without throwing
		setCurrencyFormat('{bad-json');
		expect(formatCurrency(10)).toBe('10.00');

		// Out-of-range maxDec argument is also clamped safely
		setCurrencyFormat(USD_FORMAT);
		expect(formatCurrency(10, undefined, 250)).toBe('10.00000000');
		expect(formatCurrency(10, undefined, -4)).toBe('10');
		expect(formatCurrency(10, undefined, NaN)).toBe('10.00');
	});
});

describe('month arithmetic and ranges', () => {
	it('adjusts months across year boundaries while preserving YYYY-MM vs YYYY-MM-DD', () => {
		expect(adjustMonthStr('2026-01-01', -1)).toBe('2025-12-01');
		expect(adjustMonthStr('2026-12-01', 1)).toBe('2027-01-01');
		expect(adjustMonthStr('2026-03-01', 14)).toBe('2027-05-01');
		expect(adjustMonthStr('2026-03-01', -25)).toBe('2024-02-01');
		expect(adjustMonthStr('2026-01', -1)).toBe('2025-12');
		expect(adjustMonthStr('', 1)).toBe('');
		expect(getPreviousMonthStr('2026-01-01')).toBe('2025-12-01');
	});

	it('generates continuous month lists and trailing 12 months', () => {
		expect(generateContinuousMonths('2025-11-01', '2026-02-01')).toEqual([
			'2025-11-01',
			'2025-12-01',
			'2026-01-01',
			'2026-02-01'
		]);
		expect(generateContinuousMonths('2026-03', '2026-03')).toEqual(['2026-03']);
		expect(generateContinuousMonths('2026-05-01', '2026-03-01')).toEqual([]);

		const trailing = getTrailing12Months('2026-03-01');
		expect(trailing).toHaveLength(12);
		expect(trailing[0]).toBe('2026-02-01');
		expect(trailing[11]).toBe('2025-03-01');
	});
});

describe('group note settings parse, format, and status', () => {
	it('round-trips user note, events, escaped multiline group note, and group target settings', () => {
		const formatted = formatCategoryNote('Personal reminder', {
			events: [
				{ type: 'disabled', month: '2026-06' },
				{ type: 'active', month: '2026-02', amount: 450.5 }
			],
			groupNote: 'Line 1\nLine 2 with \\ backslash',
			groupTargetType: 'CAPPED_MF',
			groupTargetAmount: 1200,
			groupTargetMonth: '2026-12-01',
			groupTargetNeedsWholeAmount: true,
			groupTargetCadence: 2,
			groupTargetCadenceFrequency: 1,
			groupTargetDay: 5,
			groupTargetCreatedOn: '2026-03-01',
			groupTargetCap: 3000,
			groupTargetSnoozedMonths: ['2026-04', '2026-03', '2026-03']
		});

		const parsed = parseCategoryNote(formatted);
		expect(parsed.userNote).toBe('Personal reminder');
		expect(parsed.settings.events).toEqual([
			{ type: 'active', month: '2026-02', amount: 450.5 },
			{ type: 'disabled', month: '2026-06' }
		]);
		expect(parsed.settings.groupNote).toBe('Line 1\nLine 2 with \\ backslash');
		expect(parsed.settings.groupTargetType).toBe('CAPPED_MF');
		expect(parsed.settings.groupTargetAmount).toBe(1200);
		expect(parsed.settings.groupTargetMonth).toBe('2026-12-01');
		expect(parsed.settings.groupTargetNeedsWholeAmount).toBe(true);
		expect(parsed.settings.groupTargetCadence).toBe(2);
		expect(parsed.settings.groupTargetCadenceFrequency).toBe(1);
		expect(parsed.settings.groupTargetDay).toBe(5);
		expect(parsed.settings.groupTargetCreatedOn).toBe('2026-03-01');
		expect(parsed.settings.groupTargetCap).toBe(3000);
		expect(parsed.settings.groupTargetSnoozedMonths).toEqual(['2026-03', '2026-04']);

		const agg = getGroupCompanionSettings([{ note: formatted }]);
		expect(agg.groupTargetType).toBe('CAPPED_MF');
		expect(agg.groupTargetCap).toBe(3000);
		expect(agg.groupTargetSnoozedMonths).toEqual(['2026-03', '2026-04']);
	});

	it('round-trips savedTargetBeforeGroup for native and custom targets and strips group target fields', () => {
		const nativeSnapshot = snapshotCategoryTarget({
			goal_type: 'NEED',
			goal_target: 500,
			goal_cadence: 1,
			goal_cadence_frequency: 1,
			goal_day: 15,
			goal_target_month: '2026-12-01',
			goal_created_on: '2026-01-01',
			goal_needs_whole_amount: true
		});
		expect(nativeSnapshot).not.toBeNull();
		expect(parseSavedTargetSnapshot(serializeSavedTargetSnapshot(nativeSnapshot!))).toEqual(
			nativeSnapshot
		);

		const noteWithNativeBackup = formatCategoryNote('My note', {
			events: [],
			groupTargetType: 'MF',
			groupTargetAmount: 800,
			groupTargetCap: null,
			savedTargetBeforeGroup: nativeSnapshot
		});
		const parsedNative = parseCategoryNote(noteWithNativeBackup);
		expect(parsedNative.settings.savedTargetBeforeGroup).toEqual(nativeSnapshot);
		stripGroupTargetSettings(parsedNative.settings);
		expect(parsedNative.settings.groupTargetType).toBeUndefined();
		expect(parsedNative.settings.groupTargetAmount).toBeUndefined();
		expect(parsedNative.settings.savedTargetBeforeGroup).toEqual(nativeSnapshot);

		const customNote = formatCategoryNote('', {
			events: [],
			customTarget: {
				type: 'CAPPED_MF',
				cadence: 'weekly',
				amount: 50,
				cap: 400,
				startMonth: '2026-02',
				day: 5,
				snoozedMonths: ['2026-03']
			}
		});
		const customSnapshot = snapshotCategoryTarget({ goal_type: null, note: customNote });
		expect(customSnapshot).not.toBeNull();
		const noteWithCustomBackup = formatCategoryNote('', {
			events: [],
			savedTargetBeforeGroup: customSnapshot
		});
		expect(parseCategoryNote(noteWithCustomBackup).settings.savedTargetBeforeGroup).toEqual(
			customSnapshot
		);
	});

	it('parses legacy companion settings marker and omits block when settings are empty', () => {
		const legacy =
			'User note\n\n--- YNAB Companion App Settings ---\nGroup Budget Active 2026-01: 300.00\n-----------------------------------';
		const parsed = parseCategoryNote(legacy);
		expect(parsed.userNote).toBe('User note');
		expect(parsed.settings.events).toEqual([{ type: 'active', month: '2026-01', amount: 300 }]);

		expect(formatCategoryNote('  Only user note  ', { events: [] })).toBe('Only user note');
		expect(parseCategoryNote(null)).toEqual({ userNote: '', settings: { events: [] } });
	});

	it('evaluates group budget status across active, carried, disabled, and re-enabled months', () => {
		const settings = {
			events: [
				{ type: 'active' as const, month: '2026-02', amount: 500 },
				{ type: 'disabled' as const, month: '2026-05' },
				{ type: 'active' as const, month: '2026-07', amount: 600 }
			]
		};

		expect(getGroupBudgetStatus(settings, '2026-01-01')).toEqual({ active: false, amount: null });
		expect(getGroupBudgetStatus(settings, '2026-02-01')).toEqual({ active: true, amount: 500 });
		expect(getGroupBudgetStatus(settings, '2026-04-01')).toEqual({ active: true, amount: null });
		expect(getGroupBudgetStatus(settings, '2026-05-01')).toEqual({ active: false, amount: null });
		expect(getGroupBudgetStatus(settings, '2026-07-01')).toEqual({ active: true, amount: 600 });
	});

	it('aggregates group companion settings across categories in a group', () => {
		const noteA = formatCategoryNote('', {
			events: [],
			groupNote: 'Household essentials'
		});
		const noteB = formatCategoryNote('', {
			events: [],
			groupTargetType: 'MF',
			groupTargetAmount: 750,
			groupTargetNeedsWholeAmount: false
		});

		expect(getGroupCompanionSettings([{ note: noteA }, { note: noteB }])).toEqual({
			groupNote: 'Household essentials',
			groupTargetType: 'MF',
			groupTargetAmount: 750,
			groupTargetMonth: null,
			groupTargetNeedsWholeAmount: false
		});
	});

	it('does not mutate settings.events in place when sorting in formatCategoryNote', () => {
		const events = [
			{ type: 'disabled' as const, month: '2026-08' },
			{ type: 'active' as const, month: '2026-02', amount: 100 },
			{ type: 'active' as const, month: '2026-05', amount: 200 }
		];
		const originalOrder = events.map((e) => e.month);

		const formatted = formatCategoryNote('Note', { events });
		expect(events.map((e) => e.month)).toEqual(originalOrder);

		const parsed = parseCategoryNote(formatted);
		expect(parsed.settings.events.map((e) => e.month)).toEqual(['2026-02', '2026-05', '2026-08']);
	});
});

describe('cleanPayeeName', () => {
	it('handles empty values and plain strings', () => {
		expect(cleanPayeeName(null)).toBe('');
		expect(cleanPayeeName(undefined)).toBe('');
		expect(cleanPayeeName('')).toBe('');
		expect(cleanPayeeName('Whole Foods Market')).toBe('Whole Foods Market');
	});

	it('extracts preferred payee fields from objects and JSON strings', () => {
		expect(
			cleanPayeeName({
				userImportedPayee: 'Preferred Name',
				importedPayee: 'Imported Name',
				payeeName: 'Payee Name',
				name: 'Fallback Name'
			})
		).toBe('Preferred Name');
		expect(cleanPayeeName({ importedPayee: 'Imported Name', name: 'Fallback' })).toBe(
			'Imported Name'
		);
		expect(cleanPayeeName({ payeeName: 'Payee Name' })).toBe('Payee Name');
		expect(cleanPayeeName({ name: 'Fallback Name' })).toBe('Fallback Name');

		expect(cleanPayeeName(JSON.stringify({ userImportedPayee: 'Coffee Shop' }))).toBe(
			'Coffee Shop'
		);
		expect(cleanPayeeName(JSON.stringify({ importedPayee: 'Gas Station' }))).toBe('Gas Station');
		expect(cleanPayeeName(JSON.stringify({ payeeName: 'Bookstore' }))).toBe('Bookstore');
	});

	it('returns malformed JSON-like strings unchanged', () => {
		expect(cleanPayeeName('{not valid json}')).toBe('{not valid json}');
	});
});

describe('custom target note parsing and formatting', () => {
	it('round-trips monthly and weekly CAPPED_MF targets while preserving user notes', () => {
		const monthlyNote = formatCategoryNote('Emergency auto repair fund', {
			events: [],
			customTarget: {
				type: 'CAPPED_MF',
				cadence: 'monthly',
				amount: 100,
				cap: 500,
				startMonth: '2026-12',
				day: 15,
				snoozedMonths: ['2027-02', '2026-12', '2026-12']
			}
		});

		const parsedMonthly = parseCategoryNote(monthlyNote);
		expect(parsedMonthly.userNote).toBe('Emergency auto repair fund');
		expect(parsedMonthly.settings.customTarget).toEqual({
			type: 'CAPPED_MF',
			cadence: 'monthly',
			amount: 100,
			cap: 500,
			startMonth: '2026-12',
			day: 15,
			snoozedMonths: ['2026-12', '2027-02']
		});

		const weeklyNote = formatCategoryNote('', {
			events: [],
			customTarget: {
				type: 'CAPPED_MF',
				cadence: 'weekly',
				amount: 50,
				cap: 400,
				day: 5
			}
		});

		const parsedWeekly = parseCategoryNote(weeklyNote);
		expect(parsedWeekly.userNote).toBe('');
		expect(parsedWeekly.settings.customTarget).toEqual({
			type: 'CAPPED_MF',
			cadence: 'weekly',
			amount: 50,
			cap: 400,
			day: 5
		});
	});

	it('coexists with group settings and strips block cleanly when customTarget is removed', () => {
		const combined = formatCategoryNote('My note', {
			events: [{ type: 'active', month: '2026-05', amount: 300 }],
			groupTargetType: 'MF',
			groupTargetAmount: 300,
			customTarget: {
				type: 'CAPPED_MF',
				cadence: 'monthly',
				amount: 75,
				cap: 300
			}
		});

		const parsed = parseCategoryNote(combined);
		expect(parsed.settings.events).toEqual([{ type: 'active', month: '2026-05', amount: 300 }]);
		expect(parsed.settings.groupTargetType).toBe('MF');
		expect(parsed.settings.customTarget).toEqual({
			type: 'CAPPED_MF',
			cadence: 'monthly',
			amount: 75,
			cap: 300
		});

		delete parsed.settings.customTarget;
		const withOnlyGroup = formatCategoryNote(parsed.userNote, parsed.settings);
		expect(parseCategoryNote(withOnlyGroup).settings.customTarget).toBeUndefined();
		expect(parseCategoryNote(withOnlyGroup).settings.events).toHaveLength(1);

		const plain = formatCategoryNote('Only user note', { events: [] });
		expect(plain).toBe('Only user note');
	});

	it('ignores malformed, zero, or negative custom target values safely and computes deterministic signatures', () => {
		const malformed = [
			'Keep this note',
			'',
			'--- YNAB Advanced Plan Settings ---',
			'Custom Target Type: CAPPED_MF',
			'Custom Target Amount: -50',
			'Custom Target Cap: 0',
			'-----------------------------------'
		].join('\n');

		const parsedMalformed = parseCategoryNote(malformed);
		expect(parsedMalformed.userNote).toBe('Keep this note');
		expect(parsedMalformed.settings.customTarget).toBeUndefined();
		expect(getCustomTargetSignature(malformed)).toBe('');

		const valid = formatCategoryNote('Keep', {
			events: [],
			customTarget: {
				type: 'CAPPED_MF',
				cadence: 'monthly',
				amount: 100,
				cap: 500,
				startMonth: '2026-12'
			}
		});
		expect(getCustomTargetSignature(valid)).toBe('CAPPED_MF:monthly:100.00:500.00:2026-12::');
	});

	it('escapes END_MARKER and hyphen runs in Group Note and anchors END_MARKER to whole lines', () => {
		const dangerousGroupNote = [
			'Header section',
			'-----------------------------------',
			'--- YNAB Advanced Plan Settings ---',
			'Literal backslash-dash: \\- and double \\\\-- end'
		].join('\n');

		const formatted = formatCategoryNote('User top note', {
			events: [{ type: 'active', month: '2026-12', amount: 250 }],
			groupNote: dangerousGroupNote,
			groupTargetType: 'MF',
			groupTargetAmount: 400,
			customTarget: {
				type: 'CAPPED_MF',
				cadence: 'monthly',
				amount: 100,
				cap: 500
			}
		});

		const roundTripped = parseCategoryNote(formatted);
		expect(roundTripped.userNote).toBe('User top note');
		expect(roundTripped.settings.groupNote).toBe(dangerousGroupNote);
		expect(roundTripped.settings.groupTargetType).toBe('MF');
		expect(roundTripped.settings.groupTargetAmount).toBe(400);
		expect(roundTripped.settings.customTarget).toEqual({
			type: 'CAPPED_MF',
			cadence: 'monthly',
			amount: 100,
			cap: 500
		});

		// Legacy unescaped mid-line END_MARKER inside Group Note must still parse trailing settings intact
		const legacyUnescaped = [
			'User note',
			'',
			'--- YNAB Advanced Plan Settings ---',
			'Group Note: -----------------------------------',
			'Custom Target Type: CAPPED_MF',
			'Custom Target Cadence: monthly',
			'Custom Target Amount: 80.00',
			'Custom Target Cap: 240.00',
			'-----------------------------------'
		].join('\n');
		const legacyParsed = parseCategoryNote(legacyUnescaped);
		expect(legacyParsed.userNote).toBe('User note');
		expect(legacyParsed.settings.groupNote).toBe('-----------------------------------');
		expect(legacyParsed.settings.customTarget?.amount).toBe(80);
		expect(legacyParsed.settings.customTarget?.cap).toBe(240);
	});

	it('memoizes parseCategoryNote with mutation isolation and bounded 500-entry eviction', () => {
		clearParseCategoryNoteCache();
		expect(getParseCategoryNoteCacheSize()).toBe(0);

		const noteA = formatCategoryNote('Groceries note', {
			events: [{ type: 'active', month: '2026-03', amount: 300 }],
			customTarget: {
				type: 'CAPPED_MF',
				cadence: 'monthly',
				amount: 100,
				cap: 500,
				snoozedMonths: ['2026-04']
			}
		});

		const first = parseCategoryNote(noteA);
		expect(getParseCategoryNoteCacheSize()).toBe(1);

		// Mutate returned arrays/objects like callers in +page.svelte do
		first.settings.events.push({ type: 'disabled', month: '2026-05' });
		first.settings.events[0].amount = 9999;
		first.settings.customTarget!.amount = 1;
		first.settings.customTarget!.snoozedMonths!.push('2026-06');

		// Cache hit must return an uncorrupted clone and keep size at 1
		const second = parseCategoryNote(noteA);
		expect(getParseCategoryNoteCacheSize()).toBe(1);
		expect(second.settings.events).toEqual([{ type: 'active', month: '2026-03', amount: 300 }]);
		expect(second.settings.customTarget?.amount).toBe(100);
		expect(second.settings.customTarget?.snoozedMonths).toEqual(['2026-04']);

		// Changing the note string invalidates lookup via new key
		const noteB = formatCategoryNote('Updated note', {
			events: [{ type: 'active', month: '2026-04', amount: 450 }]
		});
		const parsedB = parseCategoryNote(noteB);
		expect(parsedB.userNote).toBe('Updated note');
		expect(parsedB.settings.events).toEqual([{ type: 'active', month: '2026-04', amount: 450 }]);
		expect(getParseCategoryNoteCacheSize()).toBe(2);

		// Bounded capacity never exceeds 500 entries
		for (let i = 0; i < 600; i++) {
			parseCategoryNote(`Unique note ${i}`);
		}
		expect(getParseCategoryNoteCacheSize()).toBe(500);

		clearParseCategoryNoteCache();
		expect(getParseCategoryNoteCacheSize()).toBe(0);
	});
});
