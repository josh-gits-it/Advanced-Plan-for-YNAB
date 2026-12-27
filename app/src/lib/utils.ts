export interface YnabCurrencyFormat {
	iso_code: string;
	example_format: string;
	decimal_digits: number;
	decimal_separator: string;
	symbol_first: boolean;
	group_separator: string;
	currency_symbol: string;
	display_symbol: boolean;
}

const DEFAULT_CURRENCY_FORMAT: YnabCurrencyFormat = {
	iso_code: 'USD',
	example_format: '123,456.78',
	decimal_digits: 2,
	decimal_separator: '.',
	symbol_first: true,
	group_separator: ',',
	currency_symbol: '$',
	display_symbol: true
};

let cachedCurrencyFormat: YnabCurrencyFormat | null = null;
let cachedCurrencyFormatRaw: string | null = null;

function clampDecimalDigits(
	val: unknown,
	fallback = DEFAULT_CURRENCY_FORMAT.decimal_digits
): number {
	if (val === null || val === undefined || val === '') return fallback;
	const num = Number(val);
	if (!Number.isFinite(num)) return fallback;
	return Math.max(0, Math.min(8, Math.trunc(num)));
}

function sanitizeCurrencyFormat(input: unknown): YnabCurrencyFormat {
	if (!input || typeof input !== 'object') {
		return { ...DEFAULT_CURRENCY_FORMAT };
	}
	const obj = input as Partial<Record<keyof YnabCurrencyFormat, unknown>>;
	const decimalSeparator =
		typeof obj.decimal_separator === 'string' && obj.decimal_separator.length > 0
			? obj.decimal_separator
			: obj.decimal_separator !== null &&
				  obj.decimal_separator !== undefined &&
				  String(obj.decimal_separator).length > 0
				? String(obj.decimal_separator)
				: DEFAULT_CURRENCY_FORMAT.decimal_separator;

	return {
		iso_code:
			typeof obj.iso_code === 'string'
				? obj.iso_code
				: obj.iso_code != null
					? String(obj.iso_code)
					: DEFAULT_CURRENCY_FORMAT.iso_code,
		example_format:
			typeof obj.example_format === 'string'
				? obj.example_format
				: obj.example_format != null
					? String(obj.example_format)
					: DEFAULT_CURRENCY_FORMAT.example_format,
		decimal_digits: clampDecimalDigits(obj.decimal_digits),
		decimal_separator: decimalSeparator,
		symbol_first:
			typeof obj.symbol_first === 'boolean'
				? obj.symbol_first
				: DEFAULT_CURRENCY_FORMAT.symbol_first,
		group_separator:
			typeof obj.group_separator === 'string'
				? obj.group_separator
				: obj.group_separator != null
					? String(obj.group_separator)
					: DEFAULT_CURRENCY_FORMAT.group_separator,
		currency_symbol:
			typeof obj.currency_symbol === 'string'
				? obj.currency_symbol
				: obj.currency_symbol != null
					? String(obj.currency_symbol)
					: DEFAULT_CURRENCY_FORMAT.currency_symbol,
		display_symbol:
			typeof obj.display_symbol === 'boolean'
				? obj.display_symbol
				: DEFAULT_CURRENCY_FORMAT.display_symbol
	};
}

export function setCurrencyFormat(raw: string | YnabCurrencyFormat): void {
	try {
		const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
		if (!parsed || typeof parsed !== 'object') {
			cachedCurrencyFormat = null;
			cachedCurrencyFormatRaw = null;
			return;
		}
		const sanitized = sanitizeCurrencyFormat(parsed);
		const serialized = JSON.stringify(sanitized);
		if (typeof localStorage !== 'undefined') {
			localStorage.setItem('ynab_currency_format', serialized);
		}
		cachedCurrencyFormat = sanitized;
		cachedCurrencyFormatRaw = serialized;
	} catch {
		cachedCurrencyFormat = null;
		cachedCurrencyFormatRaw = null;
	}
}

export function getCurrencyFormat(): YnabCurrencyFormat {
	if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
		const saved = localStorage.getItem('ynab_currency_format');
		if (saved) {
			if (saved === cachedCurrencyFormatRaw && cachedCurrencyFormat) {
				return cachedCurrencyFormat;
			}
			try {
				const parsed: unknown = JSON.parse(saved);
				const sanitized = sanitizeCurrencyFormat(parsed);
				cachedCurrencyFormat = sanitized;
				cachedCurrencyFormatRaw = saved;
				return sanitized;
			} catch {
				// Ignore invalid JSON in localStorage
			}
		} else {
			cachedCurrencyFormat = null;
			cachedCurrencyFormatRaw = null;
		}
	}
	return cachedCurrencyFormat || DEFAULT_CURRENCY_FORMAT;
}

export function safeEvaluate(expr: string): number {
	let i = 0;
	function peek() {
		return expr[i];
	}
	function consume() {
		return expr[i++];
	}

	function parseExpression(): number {
		let result = parseTerm();
		while (peek() === '+' || peek() === '-') {
			const op = consume();
			const term = parseTerm();
			if (op === '+') result += term;
			else result -= term;
		}
		return result;
	}

	function parseTerm(): number {
		let result = parseFactor();
		while (peek() === '*' || peek() === '/') {
			const op = consume();
			const factor = parseFactor();
			if (op === '*') {
				result *= factor;
			} else {
				if (factor === 0) throw new Error('Division by zero');
				result /= factor;
			}
		}
		return result;
	}

	function parseFactor(): number {
		if (peek() === '(') {
			consume(); // '('
			const result = parseExpression();
			if (peek() === ')') consume(); // ')'
			return result;
		}
		let numStr = '';
		if (peek() === '-') {
			numStr += consume();
		} else if (peek() === '+') {
			consume(); // Skip unary plus
		}
		while (peek() !== undefined && /[0-9.]/.test(peek())) {
			numStr += consume();
		}
		const num = parseFloat(numStr);
		if (isNaN(num)) {
			throw new Error('Invalid number');
		}
		return num;
	}

	const val = parseExpression();
	if (i < expr.length) {
		throw new Error('Invalid character or expression');
	}
	return val;
}

export function evaluateMathExpression(expr: string | number | null | undefined): number | null {
	if (expr === null || expr === undefined) return null;
	if (typeof expr === 'number') {
		return Number.isFinite(expr) ? expr : null;
	}
	const rawExpr = String(expr ?? '');
	if (!rawExpr) return null;
	const fmt = getCurrencyFormat();
	let cleanExpr = rawExpr.replace(/\s+/g, '').replace(/\$/g, '');
	if (fmt.currency_symbol) {
		cleanExpr = cleanExpr.split(fmt.currency_symbol).join('');
	}

	if (fmt.decimal_separator === ',') {
		// European comma-decimal locale: ',' is decimal separator; strip group separator carefully
		if (fmt.group_separator && fmt.group_separator !== '.' && fmt.group_separator !== ',') {
			cleanExpr = cleanExpr.split(fmt.group_separator).join('');
		}
		if (cleanExpr.includes(',')) {
			if (fmt.group_separator && fmt.group_separator !== ',') {
				cleanExpr = cleanExpr.split(fmt.group_separator).join('');
			}
			cleanExpr = cleanExpr.replace(/,/g, '.');
		} else if (fmt.group_separator === '.') {
			if ((fmt.decimal_digits ?? 2) === 0) {
				cleanExpr = cleanExpr.replace(/\./g, '');
			} else {
				// Only strip '.' when multiple dots appear in one number token (e.g. 1.000.000), preserving JS float strings like "150.50"
				cleanExpr = cleanExpr.replace(/\d+(?:\.\d+){2,}/g, (m) => m.replace(/\./g, ''));
			}
		}
	} else {
		// Standard dot-decimal locale: ',' is group separator
		cleanExpr = cleanExpr.replace(/,/g, '');
		if (fmt.group_separator && fmt.group_separator !== '.' && fmt.group_separator !== ',') {
			cleanExpr = cleanExpr.split(fmt.group_separator).join('');
		}
	}

	if (!/^[0-9.+\-*/()]+$/.test(cleanExpr)) {
		return null;
	}
	// Strip trailing operators so that expressions like "100.00 +" evaluate correctly as "100.00"
	cleanExpr = cleanExpr.replace(/[+\-*/]+$/, '');
	if (cleanExpr === '') {
		return null;
	}
	try {
		const result = safeEvaluate(cleanExpr);
		if (typeof result === 'number') {
			if (isNaN(result) || !isFinite(result)) {
				return NaN; // Explicit math error (e.g. division by zero)
			}
			return result;
		}
	} catch (e: unknown) {
		if (e instanceof Error && e.message === 'Division by zero') {
			return NaN;
		}
	}
	return null;
}

export function formatCurrency(
	val: number | string | null | undefined,
	minDec?: number,
	maxDec?: number
): string {
	if (val === null || val === undefined) {
		val = 0;
	} else if (typeof val === 'string' && isNaN(Number(val))) {
		const evaluated = evaluateMathExpression(val);
		if (evaluated !== null && !isNaN(evaluated)) {
			val = evaluated;
		} else {
			val = 0;
		}
	} else if (isNaN(Number(val))) {
		val = 0;
	}
	const fmt = getCurrencyFormat();
	const decimalDigits =
		maxDec !== undefined ? clampDecimalDigits(maxDec, fmt.decimal_digits) : fmt.decimal_digits;
	const zeroThreshold = 0.5 * Math.pow(10, -decimalDigits);

	let num = Number(val);
	if (Math.abs(num) < zeroThreshold) {
		num = 0;
	}

	const parts = num.toFixed(decimalDigits).split('.');
	const integerPart = parts[0];
	const decimalPart = parts[1] || '';

	const absInt = Math.abs(Number(integerPart)).toString();
	let formattedInt = '';
	let count = 0;
	for (let i = absInt.length - 1; i >= 0; i--) {
		formattedInt = absInt[i] + formattedInt;
		count++;
		if (count % 3 === 0 && i > 0) {
			formattedInt = fmt.group_separator + formattedInt;
		}
	}
	if (num < 0) {
		formattedInt = '-' + formattedInt;
	}

	let result = formattedInt;
	if (decimalDigits > 0 && decimalPart) {
		result += fmt.decimal_separator + decimalPart;
	}
	return result;
}

export function formatCurrencyWithSymbol(val: number | string | null | undefined): string {
	if (val === null || val === undefined || isNaN(Number(val))) {
		val = 0;
	}
	const fmt = getCurrencyFormat();
	const decimalDigits = fmt.decimal_digits ?? 2;
	const zeroThreshold = 0.5 * Math.pow(10, -decimalDigits);

	let numVal = Number(val);
	if (Math.abs(numVal) < zeroThreshold) {
		numVal = 0;
	}
	const isNegative = numVal < 0;
	const formattedNum = formatCurrency(Math.abs(numVal));

	if (!fmt.display_symbol) {
		return isNegative ? '-' + formattedNum : formattedNum;
	}

	let result: string;
	if (fmt.symbol_first) {
		result = `${fmt.currency_symbol}${formattedNum}`;
	} else {
		result = `${formattedNum}${fmt.currency_symbol}`;
	}

	if (isNegative) {
		result = '-' + result;
	}
	return result;
}

export function getTodayDateStr(): string {
	const now = new Date();
	const y = now.getFullYear();
	const m = String(now.getMonth() + 1).padStart(2, '0');
	const d = String(now.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

export function formatMonthHeader(dateStr: string): string {
	if (!dateStr) return '';
	const [year, month] = dateStr.split('-');
	const monthNames = [
		'Jan',
		'Feb',
		'Mar',
		'Apr',
		'May',
		'Jun',
		'Jul',
		'Aug',
		'Sep',
		'Oct',
		'Nov',
		'Dec'
	];
	return `${monthNames[parseInt(month) - 1]} ${year}`;
}

export interface GroupBudgetEvent {
	type: 'active' | 'disabled';
	month: string; // YYYY-MM
	amount?: number; // Only for 'active'
}

export interface CustomTargetSettings {
	type: 'CAPPED_MF';
	cadence: 'monthly' | 'weekly';
	amount: number;
	cap: number;
	startMonth?: string | null; // YYYY-MM
	day?: number | null; // Monthly: 1..31 or null; Weekly: 0..6
	snoozedMonths?: string[]; // sorted unique YYYY-MM
}

export type SavedTargetSnapshot =
	| {
			kind: 'native';
			goalType: 'TB' | 'TBD' | 'MF' | 'NEED';
			goalTarget: number;
			goalCadence?: number | null;
			goalCadenceFrequency?: number | null;
			goalDay?: number | null;
			goalTargetMonth?: string | null;
			goalCreatedOn?: string | null;
			goalNeedsWholeAmount?: boolean | null;
	  }
	| {
			kind: 'custom';
			customTarget: CustomTargetSettings;
	  };

export interface CompanionSettings {
	events: GroupBudgetEvent[];
	groupNote?: string;
	groupTargetType?: 'TB' | 'TBD' | 'MF' | 'NEED' | 'CAPPED_MF' | null;
	groupTargetAmount?: number | null;
	groupTargetMonth?: string | null;
	groupTargetNeedsWholeAmount?: boolean | null;
	groupTargetCadence?: number | null;
	groupTargetCadenceFrequency?: number | null;
	groupTargetDay?: number | null;
	groupTargetCreatedOn?: string | null;
	groupTargetCap?: number | null;
	groupTargetSnoozedMonths?: string[];
	customTarget?: CustomTargetSettings | null;
	savedTargetBeforeGroup?: SavedTargetSnapshot | null;
}

export function serializeSavedTargetSnapshot(snapshot: SavedTargetSnapshot): string {
	if (snapshot.kind === 'native') {
		return [
			'native',
			snapshot.goalType,
			snapshot.goalTarget.toFixed(2),
			snapshot.goalCadence ?? '',
			snapshot.goalCadenceFrequency ?? '',
			snapshot.goalDay ?? '',
			snapshot.goalTargetMonth ?? '',
			snapshot.goalCreatedOn ?? '',
			snapshot.goalNeedsWholeAmount ? 'true' : 'false'
		].join('|');
	}
	const ct = snapshot.customTarget;
	const snoozed = ct.snoozedMonths?.length ? ct.snoozedMonths.join(',') : '';
	return [
		'custom',
		ct.type,
		ct.cadence === 'weekly' ? 'weekly' : 'monthly',
		ct.amount.toFixed(2),
		ct.cap.toFixed(2),
		ct.startMonth ?? '',
		ct.day !== null && ct.day !== undefined ? String(ct.day) : '',
		snoozed
	].join('|');
}

export function parseSavedTargetSnapshot(raw: string): SavedTargetSnapshot | null {
	const parts = raw.trim().split('|');
	if (parts[0] === 'native' && parts.length >= 3) {
		const goalType = parts[1].trim().toUpperCase();
		const goalTarget = parseFloat(parts[2]);
		if (
			(goalType !== 'TB' && goalType !== 'TBD' && goalType !== 'MF' && goalType !== 'NEED') ||
			!Number.isFinite(goalTarget) ||
			goalTarget <= 0
		) {
			return null;
		}
		const cadence = parts[3] !== undefined && parts[3] !== '' ? parseInt(parts[3], 10) : null;
		const cadenceFreq = parts[4] !== undefined && parts[4] !== '' ? parseInt(parts[4], 10) : null;
		const day = parts[5] !== undefined && parts[5] !== '' ? parseInt(parts[5], 10) : null;
		const targetMonth = parts[6] ? parts[6].trim() : null;
		const createdOn = parts[7] ? parts[7].trim() : null;
		const needsWhole = parts[8] ? parts[8].toLowerCase() === 'true' : false;
		return {
			kind: 'native',
			goalType,
			goalTarget,
			goalCadence: cadence !== null && Number.isInteger(cadence) ? cadence : null,
			goalCadenceFrequency:
				cadenceFreq !== null && Number.isInteger(cadenceFreq) ? cadenceFreq : null,
			goalDay: day !== null && Number.isInteger(day) ? day : null,
			goalTargetMonth: targetMonth || null,
			goalCreatedOn: createdOn || null,
			goalNeedsWholeAmount: needsWhole
		};
	}
	if (parts[0] === 'custom' && parts.length >= 5) {
		const type = parts[1].trim().toUpperCase();
		const cadence: 'monthly' | 'weekly' =
			parts[2].trim().toLowerCase() === 'weekly' ? 'weekly' : 'monthly';
		const amount = parseFloat(parts[3]);
		const cap = parseFloat(parts[4]);
		if (
			type !== 'CAPPED_MF' ||
			!Number.isFinite(amount) ||
			amount <= 0 ||
			!Number.isFinite(cap) ||
			cap <= 0
		) {
			return null;
		}
		const startMonth =
			parts[5] && /^\d{4}-\d{2}/.test(parts[5].trim()) ? parts[5].trim().slice(0, 7) : null;
		const parsedDay = parts[6] !== undefined && parts[6] !== '' ? parseInt(parts[6], 10) : null;
		const day =
			parsedDay !== null && Number.isInteger(parsedDay)
				? cadence === 'weekly'
					? parsedDay >= 0 && parsedDay <= 6
						? parsedDay
						: 6
					: parsedDay >= 1 && parsedDay <= 31
						? parsedDay
						: null
				: null;
		const snoozedMonths = parts[7]
			? Array.from(
					new Set(
						parts[7]
							.split(',')
							.map((m) => m.trim().slice(0, 7))
							.filter((m) => /^\d{4}-\d{2}$/.test(m))
					)
				).sort((a, b) => a.localeCompare(b))
			: [];
		return {
			kind: 'custom',
			customTarget: {
				type: 'CAPPED_MF',
				cadence,
				amount,
				cap,
				...(startMonth ? { startMonth } : {}),
				...(day !== null ? { day } : {}),
				...(snoozedMonths.length > 0 ? { snoozedMonths } : {})
			}
		};
	}
	return null;
}

export function stripGroupTargetSettings(settings: CompanionSettings): void {
	delete settings.groupTargetType;
	delete settings.groupTargetAmount;
	delete settings.groupTargetMonth;
	delete settings.groupTargetNeedsWholeAmount;
	delete settings.groupTargetCadence;
	delete settings.groupTargetCadenceFrequency;
	delete settings.groupTargetDay;
	delete settings.groupTargetCreatedOn;
	delete settings.groupTargetCap;
	delete settings.groupTargetSnoozedMonths;
}

export function stripGroupCompanionSettings(settings: CompanionSettings): void {
	stripGroupTargetSettings(settings);
	delete settings.groupNote;
	settings.events = [];
}

export function serializeGroupEvents(events: readonly GroupBudgetEvent[]): string {
	if (!events || events.length === 0) return '';
	return [...events]
		.sort((a, b) => a.month.localeCompare(b.month) || a.type.localeCompare(b.type))
		.map((e) => `${e.month}:${e.type}:${e.amount ?? ''}`)
		.join('|');
}

export function serializeGroupTargetSettings(settings: CompanionSettings): string {
	if (!settings.groupTargetType) return 'NONE';
	const snoozed = settings.groupTargetSnoozedMonths?.length
		? [...settings.groupTargetSnoozedMonths].sort((a, b) => a.localeCompare(b)).join(',')
		: '';
	return [
		settings.groupTargetType,
		settings.groupTargetAmount ?? '',
		settings.groupTargetMonth ?? '',
		settings.groupTargetNeedsWholeAmount === undefined
			? ''
			: settings.groupTargetNeedsWholeAmount
				? '1'
				: '0',
		settings.groupTargetCadence ?? '',
		settings.groupTargetCadenceFrequency ?? '',
		settings.groupTargetDay ?? '',
		settings.groupTargetCreatedOn ?? '',
		settings.groupTargetCap ?? '',
		snoozed
	].join('|');
}

/**
 * Resolves the authoritative group budget events timeline across active categories in a group.
 * Uses majority vote over canonical serialized timelines; on ties between non-empty and empty,
 * non-empty wins so adding a blank category to a 1-category grouped budget preserves the group.
 * Conversely, a strict majority of empty timelines defeats a single stale/moved-in outlier.
 */
export function getGroupBudgetEvents(
	groupCategories: Array<{ note?: string | null }>
): GroupBudgetEvent[] {
	const counts = new Map<string, { count: number; events: GroupBudgetEvent[]; firstIdx: number }>();
	for (let i = 0; i < groupCategories.length; i++) {
		const events = parseCategoryNote(groupCategories[i].note).settings.events;
		const key = serializeGroupEvents(events);
		const existing = counts.get(key);
		if (existing) {
			existing.count++;
		} else {
			counts.set(key, {
				count: 1,
				events: events.map((e) => ({ ...e })),
				firstIdx: i
			});
		}
	}

	let bestKey = '';
	let bestEntry: { count: number; events: GroupBudgetEvent[]; firstIdx: number } | null = null;
	for (const [key, entry] of counts.entries()) {
		if (!bestEntry) {
			bestKey = key;
			bestEntry = entry;
			continue;
		}
		if (entry.count > bestEntry.count) {
			bestKey = key;
			bestEntry = entry;
		} else if (entry.count === bestEntry.count) {
			const entryNonEmpty = key !== '';
			const bestNonEmpty = bestKey !== '';
			if (entryNonEmpty && !bestNonEmpty) {
				bestKey = key;
				bestEntry = entry;
			} else if (entryNonEmpty === bestNonEmpty && entry.firstIdx < bestEntry.firstIdx) {
				bestKey = key;
				bestEntry = entry;
			}
		}
	}

	return bestEntry ? bestEntry.events.map((e) => ({ ...e })) : [];
}

export function snapshotCategoryTarget(cat: {
	goal_type?: string | null;
	goal_target?: number | string | null;
	goal_cadence?: number | null;
	goal_cadence_frequency?: number | null;
	goal_day?: number | null;
	goal_target_month?: string | null;
	goal_created_on?: string | null;
	goal_creation_month?: string | null;
	goal_needs_whole_amount?: boolean | null;
	note?: string | null;
}): SavedTargetSnapshot | null {
	const rawType = typeof cat.goal_type === 'string' ? cat.goal_type.trim().toUpperCase() : '';
	const rawTarget =
		cat.goal_target !== null && cat.goal_target !== undefined
			? typeof cat.goal_target === 'number'
				? cat.goal_target
				: parseFloat(String(cat.goal_target))
			: NaN;
	if (
		(rawType === 'TB' || rawType === 'TBD' || rawType === 'MF' || rawType === 'NEED') &&
		Number.isFinite(rawTarget) &&
		rawTarget > 0
	) {
		return {
			kind: 'native',
			goalType: rawType,
			goalTarget: rawTarget,
			goalCadence: cat.goal_cadence ?? null,
			goalCadenceFrequency: cat.goal_cadence_frequency ?? null,
			goalDay: cat.goal_day ?? null,
			goalTargetMonth: cat.goal_target_month ?? null,
			goalCreatedOn: cat.goal_created_on ?? cat.goal_creation_month ?? null,
			goalNeedsWholeAmount: !!cat.goal_needs_whole_amount
		};
	}
	const customTarget = parseCategoryNote(cat.note).settings.customTarget;
	if (
		customTarget &&
		customTarget.type === 'CAPPED_MF' &&
		Number.isFinite(customTarget.amount) &&
		customTarget.amount > 0 &&
		Number.isFinite(customTarget.cap) &&
		customTarget.cap > 0
	) {
		return {
			kind: 'custom',
			customTarget: {
				...customTarget,
				...(customTarget.snoozedMonths ? { snoozedMonths: [...customTarget.snoozedMonths] } : {})
			}
		};
	}
	return null;
}

export const START_MARKER = '--- YNAB Advanced Plan Settings ---';
export const END_MARKER = '-----------------------------------';

type ParsedCategoryNote = {
	userNote: string;
	settings: CompanionSettings;
};

const PARSE_CATEGORY_NOTE_CACHE_MAX = 500;
const parseCategoryNoteCache = new Map<string, ParsedCategoryNote>();

function cloneParsedCategoryNote(entry: ParsedCategoryNote): ParsedCategoryNote {
	const s = entry.settings;
	const settings: CompanionSettings = {
		...s,
		events: s.events.map((e) => ({ ...e })),
		...(s.groupTargetSnoozedMonths
			? { groupTargetSnoozedMonths: [...s.groupTargetSnoozedMonths] }
			: {})
	};
	if (s.customTarget) {
		settings.customTarget = {
			...s.customTarget,
			...(s.customTarget.snoozedMonths ? { snoozedMonths: [...s.customTarget.snoozedMonths] } : {})
		};
	}
	if (s.savedTargetBeforeGroup) {
		settings.savedTargetBeforeGroup =
			s.savedTargetBeforeGroup.kind === 'custom'
				? {
						kind: 'custom',
						customTarget: {
							...s.savedTargetBeforeGroup.customTarget,
							...(s.savedTargetBeforeGroup.customTarget.snoozedMonths
								? { snoozedMonths: [...s.savedTargetBeforeGroup.customTarget.snoozedMonths] }
								: {})
						}
					}
				: { ...s.savedTargetBeforeGroup };
	}
	return { userNote: entry.userNote, settings };
}

function cacheParsedCategoryNote(key: string, result: ParsedCategoryNote): ParsedCategoryNote {
	if (parseCategoryNoteCache.size >= PARSE_CATEGORY_NOTE_CACHE_MAX) {
		const oldestKey = parseCategoryNoteCache.keys().next().value;
		if (oldestKey !== undefined) {
			parseCategoryNoteCache.delete(oldestKey);
		}
	}
	parseCategoryNoteCache.set(key, result);
	return cloneParsedCategoryNote(result);
}

export function clearParseCategoryNoteCache(): void {
	parseCategoryNoteCache.clear();
}

export function getParseCategoryNoteCacheSize(): number {
	return parseCategoryNoteCache.size;
}

export function parseCategoryNote(fullNote: string | null | undefined): ParsedCategoryNote {
	const settings: CompanionSettings = { events: [] };
	if (!fullNote) {
		return { userNote: '', settings };
	}

	const cached = parseCategoryNoteCache.get(fullNote);
	if (cached) {
		parseCategoryNoteCache.delete(fullNote);
		parseCategoryNoteCache.set(fullNote, cached);
		return cloneParsedCategoryNote(cached);
	}

	let startIdx = fullNote.indexOf(START_MARKER);
	let markerLength = START_MARKER.length;
	if (startIdx === -1) {
		const oldMarker = '--- YNAB Companion App Settings ---';
		startIdx = fullNote.indexOf(oldMarker);
		markerLength = oldMarker.length;
	}
	let endIdx = -1;
	let endMarkerSpan = END_MARKER.length;
	if (startIdx !== -1) {
		const afterStart = startIdx + markerLength;
		const tail = fullNote.slice(afterStart);
		const lineAnchoredEnd =
			/\r?\n([ \t]*-----------------------------------[ \t]*)(?=\r?\n|$)/.exec(tail);
		if (lineAnchoredEnd) {
			const newlineLen = lineAnchoredEnd[0].length - lineAnchoredEnd[1].length;
			endIdx = afterStart + lineAnchoredEnd.index + newlineLen;
			endMarkerSpan = lineAnchoredEnd[1].length;
		} else {
			endIdx = fullNote.indexOf(END_MARKER, afterStart);
		}
	}

	if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
		const userNote = (fullNote.slice(0, startIdx) + fullNote.slice(endIdx + endMarkerSpan)).trim();
		const settingsBlock = fullNote.slice(startIdx + markerLength, endIdx);

		let customType: string | null = null;
		let customCadence: string | null = null;
		let customAmount: number | null = null;
		let customCap: number | null = null;
		let customStartMonth: string | null = null;
		let customDay: number | null | undefined = undefined;
		const customSnoozedMonths: string[] = [];
		const groupSnoozedMonths: string[] = [];

		const lines = settingsBlock.split(/\r?\n/);
		lines.forEach((line) => {
			const activeMatch = line.match(/^\s*Group Budget Active\s+(\d{4}-\d{2})\s*:\s*([\d.]+)\s*$/i);
			if (activeMatch) {
				const month = activeMatch[1];
				const amount = parseFloat(activeMatch[2]);
				if (!isNaN(amount)) {
					settings.events.push({ type: 'active', month, amount });
				}
				return;
			}

			const disabledMatch = line.match(/^\s*Group Budget Disabled\s+(\d{4}-\d{2})\s*$/i);
			if (disabledMatch) {
				const month = disabledMatch[1];
				settings.events.push({ type: 'disabled', month });
				return;
			}

			const groupNoteMatch = line.match(/^\s*Group Note\s*:\s*(.*)$/i);
			if (groupNoteMatch) {
				settings.groupNote = groupNoteMatch[1].replace(/\\([\\n-])/g, (_, ch) =>
					ch === 'n' ? '\n' : ch
				);
				return;
			}

			const groupTargetTypeMatch = line.match(/^\s*Group Target Type\s*:\s*(.*)\s*$/i);
			if (groupTargetTypeMatch) {
				const rawType = groupTargetTypeMatch[1].trim().toUpperCase();
				if (
					rawType === 'TB' ||
					rawType === 'TBD' ||
					rawType === 'MF' ||
					rawType === 'NEED' ||
					rawType === 'CAPPED_MF'
				) {
					settings.groupTargetType = rawType;
				}
				return;
			}

			const groupTargetAmountMatch = line.match(/^\s*Group Target Amount\s*:\s*([\d.]+)\s*$/i);
			if (groupTargetAmountMatch) {
				settings.groupTargetAmount = parseFloat(groupTargetAmountMatch[1]);
				return;
			}

			const groupTargetMonthMatch = line.match(/^\s*Group Target Month\s*:\s*(.*)\s*$/i);
			if (groupTargetMonthMatch) {
				settings.groupTargetMonth = groupTargetMonthMatch[1].trim();
				return;
			}

			const groupTargetNeedsWholeAmountMatch = line.match(
				/^\s*Group Target Needs Whole Amount\s*:\s*(true|false)\s*$/i
			);
			if (groupTargetNeedsWholeAmountMatch) {
				settings.groupTargetNeedsWholeAmount =
					groupTargetNeedsWholeAmountMatch[1].toLowerCase() === 'true';
				return;
			}

			const groupTargetCadenceMatch = line.match(/^\s*Group Target Cadence\s*:\s*(-?\d+)\s*$/i);
			if (groupTargetCadenceMatch) {
				const parsed = parseInt(groupTargetCadenceMatch[1], 10);
				if (Number.isInteger(parsed) && parsed >= 0) {
					settings.groupTargetCadence = parsed;
				}
				return;
			}

			const groupTargetCadenceFreqMatch = line.match(
				/^\s*Group Target Cadence Frequency\s*:\s*(-?\d+)\s*$/i
			);
			if (groupTargetCadenceFreqMatch) {
				const parsed = parseInt(groupTargetCadenceFreqMatch[1], 10);
				if (Number.isInteger(parsed) && parsed >= 1) {
					settings.groupTargetCadenceFrequency = parsed;
				}
				return;
			}

			const groupTargetDayMatch = line.match(/^\s*Group Target Day\s*:\s*(-?\d+)\s*$/i);
			if (groupTargetDayMatch) {
				const parsed = parseInt(groupTargetDayMatch[1], 10);
				if (Number.isInteger(parsed)) {
					settings.groupTargetDay = parsed;
				}
				return;
			}

			const groupTargetCreatedOnMatch = line.match(
				/^\s*Group Target Created On\s*:\s*(\d{4}-\d{2}(?:-\d{2})?)\s*$/i
			);
			if (groupTargetCreatedOnMatch) {
				const raw = groupTargetCreatedOnMatch[1].trim();
				settings.groupTargetCreatedOn = raw.length === 7 ? `${raw}-01` : raw;
				return;
			}

			const groupTargetCapMatch = line.match(
				/^\s*Group Target Cap\s*:\s*([+-]?\d+(?:\.\d+)?)\s*$/i
			);
			if (groupTargetCapMatch) {
				const parsed = parseFloat(groupTargetCapMatch[1]);
				if (Number.isFinite(parsed) && parsed > 0) {
					settings.groupTargetCap = parsed;
				}
				return;
			}

			const groupTargetSnoozedMatch = line.match(/^\s*Group Target Snoozed\s*:\s*(.*)\s*$/i);
			if (groupTargetSnoozedMatch) {
				const parts = groupTargetSnoozedMatch[1].split(',');
				for (const part of parts) {
					const ym = part.trim().slice(0, 7);
					if (/^\d{4}-\d{2}$/.test(ym)) {
						groupSnoozedMonths.push(ym);
					}
				}
				return;
			}

			const savedTargetMatch = line.match(/^\s*Saved Target\s*:\s*(.*)\s*$/i);
			if (savedTargetMatch) {
				const parsedSaved = parseSavedTargetSnapshot(savedTargetMatch[1]);
				if (parsedSaved) {
					settings.savedTargetBeforeGroup = parsedSaved;
				}
				return;
			}

			const customTargetTypeMatch = line.match(/^\s*Custom Target Type\s*:\s*(.*)\s*$/i);
			if (customTargetTypeMatch) {
				customType = customTargetTypeMatch[1].trim().toUpperCase();
				return;
			}

			const customTargetCadenceMatch = line.match(/^\s*Custom Target Cadence\s*:\s*(.*)\s*$/i);
			if (customTargetCadenceMatch) {
				customCadence = customTargetCadenceMatch[1].trim().toLowerCase();
				return;
			}

			const customTargetAmountMatch = line.match(
				/^\s*Custom Target Amount\s*:\s*([+-]?\d+(?:\.\d+)?)\s*$/i
			);
			if (customTargetAmountMatch) {
				const parsedAmount = parseFloat(customTargetAmountMatch[1]);
				if (Number.isFinite(parsedAmount) && parsedAmount > 0) {
					customAmount = parsedAmount;
				}
				return;
			}

			const customTargetCapMatch = line.match(
				/^\s*Custom Target Cap\s*:\s*([+-]?\d+(?:\.\d+)?)\s*$/i
			);
			if (customTargetCapMatch) {
				const parsedCap = parseFloat(customTargetCapMatch[1]);
				if (Number.isFinite(parsedCap) && parsedCap > 0) {
					customCap = parsedCap;
				}
				return;
			}

			const customTargetStartMatch = line.match(
				/^\s*Custom Target Start\s*:\s*(\d{4}-\d{2})(?:-\d{2})?\s*$/i
			);
			if (customTargetStartMatch) {
				customStartMonth = customTargetStartMatch[1];
				return;
			}

			const customTargetDayMatch = line.match(/^\s*Custom Target Day\s*:\s*(-?\d+)\s*$/i);
			if (customTargetDayMatch) {
				const parsedDay = parseInt(customTargetDayMatch[1], 10);
				if (Number.isInteger(parsedDay)) {
					customDay = parsedDay;
				}
				return;
			}

			const customTargetSnoozedMatch = line.match(/^\s*Custom Target Snoozed\s*:\s*(.*)\s*$/i);
			if (customTargetSnoozedMatch) {
				const parts = customTargetSnoozedMatch[1].split(',');
				for (const part of parts) {
					const ym = part.trim().slice(0, 7);
					if (/^\d{4}-\d{2}$/.test(ym)) {
						customSnoozedMonths.push(ym);
					}
				}
				return;
			}
		});

		if (
			customType === 'CAPPED_MF' &&
			customAmount !== null &&
			Number.isFinite(customAmount) &&
			customAmount > 0 &&
			customCap !== null &&
			Number.isFinite(customCap) &&
			customCap > 0
		) {
			const cadence: 'monthly' | 'weekly' = customCadence === 'weekly' ? 'weekly' : 'monthly';
			let day: number | null = null;
			if (cadence === 'weekly') {
				day = typeof customDay === 'number' && customDay >= 0 && customDay <= 6 ? customDay : 6;
			} else if (typeof customDay === 'number' && customDay >= 1 && customDay <= 31) {
				day = customDay;
			}
			const uniqueSnoozed = Array.from(new Set(customSnoozedMonths)).sort((a, b) =>
				a.localeCompare(b)
			);
			settings.customTarget = {
				type: 'CAPPED_MF',
				cadence,
				amount: customAmount,
				cap: customCap,
				...(customStartMonth ? { startMonth: customStartMonth } : {}),
				...(day !== null ? { day } : {}),
				...(uniqueSnoozed.length > 0 ? { snoozedMonths: uniqueSnoozed } : {})
			};
		}

		if (groupSnoozedMonths.length > 0) {
			settings.groupTargetSnoozedMonths = Array.from(new Set(groupSnoozedMonths)).sort((a, b) =>
				a.localeCompare(b)
			);
		}

		settings.events.sort((a, b) => a.month.localeCompare(b.month));
		return cacheParsedCategoryNote(fullNote, { userNote, settings });
	}

	return cacheParsedCategoryNote(fullNote, { userNote: fullNote.trim(), settings });
}

export function formatCategoryNote(userNote: string, settings: CompanionSettings): string {
	const trimmedUser = userNote.trim();
	const ct = settings.customTarget;
	const hasValidCustomTarget = !!(
		ct &&
		ct.type === 'CAPPED_MF' &&
		Number.isFinite(ct.amount) &&
		ct.amount > 0 &&
		Number.isFinite(ct.cap) &&
		ct.cap > 0
	);

	if (
		settings.events.length === 0 &&
		!settings.groupNote &&
		!settings.groupTargetType &&
		settings.groupTargetAmount == null &&
		!settings.groupTargetMonth &&
		settings.groupTargetNeedsWholeAmount == null &&
		!hasValidCustomTarget &&
		!settings.savedTargetBeforeGroup
	) {
		return trimmedUser;
	}

	const sortedEvents = [...settings.events].sort((a, b) => a.month.localeCompare(b.month));

	const settingsLines = sortedEvents.map((event) => {
		if (event.type === 'active') {
			return `Group Budget Active ${event.month}: ${event.amount!.toFixed(2)}`;
		} else {
			return `Group Budget Disabled ${event.month}`;
		}
	});

	if (settings.groupNote !== undefined && settings.groupNote !== null) {
		const escapedGroupNote = settings.groupNote
			.replace(/\\/g, '\\\\')
			.replace(/\r?\n/g, '\\n')
			.replace(/-(?=--)/g, '\\-');
		settingsLines.push(`Group Note: ${escapedGroupNote}`);
	}
	if (settings.groupTargetType) {
		settingsLines.push(`Group Target Type: ${settings.groupTargetType}`);
	}
	if (settings.groupTargetAmount != null) {
		settingsLines.push(`Group Target Amount: ${settings.groupTargetAmount.toFixed(2)}`);
	}
	if (settings.groupTargetMonth) {
		settingsLines.push(`Group Target Month: ${settings.groupTargetMonth}`);
	}
	if (settings.groupTargetNeedsWholeAmount != null) {
		settingsLines.push(`Group Target Needs Whole Amount: ${settings.groupTargetNeedsWholeAmount}`);
	}
	if (settings.groupTargetCadence != null && Number.isInteger(settings.groupTargetCadence)) {
		settingsLines.push(`Group Target Cadence: ${settings.groupTargetCadence}`);
	}
	if (
		settings.groupTargetCadenceFrequency != null &&
		Number.isInteger(settings.groupTargetCadenceFrequency)
	) {
		settingsLines.push(`Group Target Cadence Frequency: ${settings.groupTargetCadenceFrequency}`);
	}
	if (settings.groupTargetDay != null && Number.isInteger(settings.groupTargetDay)) {
		settingsLines.push(`Group Target Day: ${settings.groupTargetDay}`);
	}
	if (settings.groupTargetCreatedOn) {
		settingsLines.push(`Group Target Created On: ${settings.groupTargetCreatedOn}`);
	}
	if (
		settings.groupTargetCap != null &&
		Number.isFinite(settings.groupTargetCap) &&
		settings.groupTargetCap > 0
	) {
		settingsLines.push(`Group Target Cap: ${settings.groupTargetCap.toFixed(2)}`);
	}
	if (settings.groupTargetSnoozedMonths && settings.groupTargetSnoozedMonths.length > 0) {
		const uniqueSnoozed = Array.from(
			new Set(
				settings.groupTargetSnoozedMonths
					.map((m) => m.trim().slice(0, 7))
					.filter((m) => /^\d{4}-\d{2}$/.test(m))
			)
		).sort((a, b) => a.localeCompare(b));
		if (uniqueSnoozed.length > 0) {
			settingsLines.push(`Group Target Snoozed: ${uniqueSnoozed.join(', ')}`);
		}
	}
	if (hasValidCustomTarget && ct) {
		const cadence: 'monthly' | 'weekly' = ct.cadence === 'weekly' ? 'weekly' : 'monthly';
		settingsLines.push(`Custom Target Type: ${ct.type}`);
		settingsLines.push(`Custom Target Cadence: ${cadence}`);
		settingsLines.push(`Custom Target Amount: ${ct.amount.toFixed(2)}`);
		settingsLines.push(`Custom Target Cap: ${ct.cap.toFixed(2)}`);
		if (ct.startMonth && /^\d{4}-\d{2}/.test(ct.startMonth.trim())) {
			settingsLines.push(`Custom Target Start: ${ct.startMonth.trim().slice(0, 7)}`);
		}
		if (ct.day !== null && ct.day !== undefined && Number.isInteger(ct.day)) {
			if (cadence === 'weekly' && ct.day >= 0 && ct.day <= 6) {
				settingsLines.push(`Custom Target Day: ${ct.day}`);
			} else if (cadence === 'monthly' && ct.day >= 1 && ct.day <= 31) {
				settingsLines.push(`Custom Target Day: ${ct.day}`);
			}
		}
		if (ct.snoozedMonths && ct.snoozedMonths.length > 0) {
			const uniqueSnoozed = Array.from(
				new Set(
					ct.snoozedMonths.map((m) => m.trim().slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m))
				)
			).sort((a, b) => a.localeCompare(b));
			if (uniqueSnoozed.length > 0) {
				settingsLines.push(`Custom Target Snoozed: ${uniqueSnoozed.join(', ')}`);
			}
		}
	}
	if (settings.savedTargetBeforeGroup) {
		settingsLines.push(
			`Saved Target: ${serializeSavedTargetSnapshot(settings.savedTargetBeforeGroup)}`
		);
	}

	if (settingsLines.length === 0) {
		return trimmedUser;
	}

	const settingsBlock = `\n\n${START_MARKER}\n${settingsLines.join('\n')}\n${END_MARKER}`;
	return trimmedUser ? `${trimmedUser}${settingsBlock}` : settingsBlock;
}

export function getCustomTargetSignature(note: string | null | undefined): string {
	const ct = parseCategoryNote(note).settings.customTarget;
	if (!ct) return '';
	const snoozed = ct.snoozedMonths?.length ? ct.snoozedMonths.join(',') : '';
	return [
		ct.type,
		ct.cadence,
		ct.amount.toFixed(2),
		ct.cap.toFixed(2),
		ct.startMonth ?? '',
		ct.day !== null && ct.day !== undefined ? String(ct.day) : '',
		snoozed
	].join(':');
}

export function getGroupBudgetStatus(
	settings: CompanionSettings,
	monthDbStr: string
): { active: boolean; amount: number | null } {
	const searchMonth = monthDbStr.slice(0, 7); // e.g. "2026-05-01" -> "2026-05"
	let lastEvent: GroupBudgetEvent | null = null;

	for (const event of settings.events) {
		if (event.month.localeCompare(searchMonth) <= 0) {
			lastEvent = event;
		} else {
			break;
		}
	}

	if (lastEvent && lastEvent.type === 'active') {
		const isSpecificMonth = lastEvent.month === searchMonth;
		return {
			active: true,
			amount: isSpecificMonth ? (lastEvent.amount !== undefined ? lastEvent.amount : null) : null
		};
	}
	return { active: false, amount: null };
}

export interface GroupCompanionSettings {
	groupNote: string;
	groupTargetType: 'TB' | 'TBD' | 'MF' | 'NEED' | 'CAPPED_MF' | null;
	groupTargetAmount: number | null;
	groupTargetMonth: string | null;
	groupTargetNeedsWholeAmount: boolean | null;
	groupTargetCadence?: number | null;
	groupTargetCadenceFrequency?: number | null;
	groupTargetDay?: number | null;
	groupTargetCreatedOn?: string | null;
	groupTargetCap?: number | null;
	groupTargetSnoozedMonths?: string[];
}

export function getGroupCompanionSettings(
	groupCategories: Array<{ note?: string | null }>
): GroupCompanionSettings {
	const noteCounts = new Map<string, { count: number; firstIdx: number }>();
	const targetCounts = new Map<
		string,
		{ count: number; firstIdx: number; settings: CompanionSettings }
	>();

	for (let i = 0; i < groupCategories.length; i++) {
		const parsed = parseCategoryNote(groupCategories[i].note).settings;

		const noteVal = parsed.groupNote || '';
		const existingNote = noteCounts.get(noteVal);
		if (existingNote) existingNote.count++;
		else noteCounts.set(noteVal, { count: 1, firstIdx: i });

		const targetKey = serializeGroupTargetSettings(parsed);
		const existingTarget = targetCounts.get(targetKey);
		if (existingTarget) existingTarget.count++;
		else targetCounts.set(targetKey, { count: 1, firstIdx: i, settings: parsed });
	}

	// Majority vote for group note; non-empty wins ties against empty, strict majority empty wins
	let groupNote = '';
	let bestNoteCount = -1;
	let bestNoteFirstIdx = Number.MAX_SAFE_INTEGER;
	for (const [noteVal, entry] of noteCounts.entries()) {
		const isBetter =
			entry.count > bestNoteCount ||
			(entry.count === bestNoteCount &&
				((noteVal !== '' && groupNote === '') ||
					(Boolean(noteVal) === Boolean(groupNote) && entry.firstIdx < bestNoteFirstIdx)));
		if (isBetter) {
			groupNote = noteVal;
			bestNoteCount = entry.count;
			bestNoteFirstIdx = entry.firstIdx;
		}
	}

	// Atomic majority vote for group target tuple (prevents frankentargets and single-outlier hijacks)
	let bestTargetKey = 'NONE';
	let bestTargetEntry: { count: number; firstIdx: number; settings: CompanionSettings } | null =
		null;
	for (const [targetKey, entry] of targetCounts.entries()) {
		if (!bestTargetEntry) {
			bestTargetKey = targetKey;
			bestTargetEntry = entry;
			continue;
		}
		if (entry.count > bestTargetEntry.count) {
			bestTargetKey = targetKey;
			bestTargetEntry = entry;
		} else if (entry.count === bestTargetEntry.count) {
			const entryActive = targetKey !== 'NONE';
			const bestActive = bestTargetKey !== 'NONE';
			if (entryActive && !bestActive) {
				bestTargetKey = targetKey;
				bestTargetEntry = entry;
			} else if (entryActive === bestActive && entry.firstIdx < bestTargetEntry.firstIdx) {
				bestTargetKey = targetKey;
				bestTargetEntry = entry;
			}
		}
	}

	const win = bestTargetKey !== 'NONE' && bestTargetEntry ? bestTargetEntry.settings : null;
	const snoozedSorted = win?.groupTargetSnoozedMonths?.length
		? Array.from(new Set(win.groupTargetSnoozedMonths)).sort((a, b) => a.localeCompare(b))
		: [];

	return {
		groupNote,
		groupTargetType: win?.groupTargetType ?? null,
		groupTargetAmount:
			win?.groupTargetAmount !== undefined && win.groupTargetAmount !== null
				? win.groupTargetAmount
				: null,
		groupTargetMonth: win?.groupTargetMonth ?? null,
		groupTargetNeedsWholeAmount:
			win?.groupTargetNeedsWholeAmount !== undefined && win.groupTargetNeedsWholeAmount !== null
				? win.groupTargetNeedsWholeAmount
				: null,
		...(win?.groupTargetCadence !== undefined && win.groupTargetCadence !== null
			? { groupTargetCadence: win.groupTargetCadence }
			: {}),
		...(win?.groupTargetCadenceFrequency !== undefined && win.groupTargetCadenceFrequency !== null
			? { groupTargetCadenceFrequency: win.groupTargetCadenceFrequency }
			: {}),
		...(win?.groupTargetDay !== undefined && win.groupTargetDay !== null
			? { groupTargetDay: win.groupTargetDay }
			: {}),
		...(win?.groupTargetCreatedOn ? { groupTargetCreatedOn: win.groupTargetCreatedOn } : {}),
		...(win?.groupTargetCap !== undefined && win.groupTargetCap !== null
			? { groupTargetCap: win.groupTargetCap }
			: {}),
		...(snoozedSorted.length > 0 ? { groupTargetSnoozedMonths: snoozedSorted } : {})
	};
}

export function cleanPayeeName(payee: unknown): string {
	if (!payee) return '';
	if (typeof payee === 'object') {
		const p = payee as Record<string, unknown>;
		return String(p.userImportedPayee || p.importedPayee || p.payeeName || p.name || payee);
	}
	if (typeof payee === 'string' && payee.trim().startsWith('{') && payee.trim().endsWith('}')) {
		try {
			const parsed = JSON.parse(payee) as Record<string, unknown>;
			return String(parsed.userImportedPayee || parsed.importedPayee || parsed.payeeName || payee);
		} catch {
			return payee;
		}
	}
	return String(payee);
}

export function formatDateDisplay(dateStr: string): string {
	if (!dateStr || typeof dateStr !== 'string') return '';
	const parts = dateStr.split('-');
	if (parts.length === 3) {
		return `${parts[1]}/${parts[2]}/${parts[0]}`;
	}
	return dateStr;
}

export function getMonthString(date: Date): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

export function getTimestamp(): string {
	const d = new Date();
	return d.toTimeString().split(' ')[0] + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

export function generateUUID(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
		const r = (Math.random() * 16) | 0;
		const v = c === 'x' ? r : (r & 0x3) | 0x8;
		return v.toString(16);
	});
}

export function adjustMonthStr(monthStr: string, delta: number): string {
	if (!monthStr) return '';
	const [yStr, mStr, dStr] = monthStr.split('-');
	let y = parseInt(yStr, 10);
	let m = parseInt(mStr, 10);
	m += delta;
	while (m < 1) {
		m += 12;
		y--;
	}
	while (m > 12) {
		m -= 12;
		y++;
	}
	const hasDay = dStr !== undefined;
	return hasDay ? `${y}-${String(m).padStart(2, '0')}-01` : `${y}-${String(m).padStart(2, '0')}`;
}

export function generateContinuousMonths(startStr: string, endStr: string): string[] {
	const monthsList: string[] = [];
	const [startYStr, startMStr] = startStr.split('-');
	const [endYStr, endMStr] = endStr.split('-');

	let currY = parseInt(startYStr, 10);
	let currM = parseInt(startMStr, 10);
	const endY = parseInt(endYStr, 10);
	const endM = parseInt(endMStr, 10);

	const hasDay = startStr.split('-').length >= 3;

	while (currY < endY || (currY === endY && currM <= endM)) {
		const monthPart = String(currM).padStart(2, '0');
		const monthStr = hasDay ? `${currY}-${monthPart}-01` : `${currY}-${monthPart}`;
		monthsList.push(monthStr);

		currM++;
		if (currM > 12) {
			currM = 1;
			currY++;
		}
	}
	return monthsList;
}

export function getPreviousMonthStr(monthStr: string): string {
	return adjustMonthStr(monthStr, -1);
}

export function getTrailing12Months(monthStr: string): string[] {
	const monthsList: string[] = [];
	let current = monthStr;
	for (let i = 0; i < 12; i++) {
		current = getPreviousMonthStr(current);
		monthsList.push(current);
	}
	return monthsList;
}
