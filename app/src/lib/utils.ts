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

export interface CompanionSettings {
	events: GroupBudgetEvent[];
	groupNote?: string;
	groupTargetType?: 'TB' | 'TBD' | 'MF' | 'NEED' | null;
	groupTargetAmount?: number | null;
	groupTargetMonth?: string | null;
	groupTargetNeedsWholeAmount?: boolean | null;
}

export const START_MARKER = '--- YNAB Advanced Plan Settings ---';
export const END_MARKER = '-----------------------------------';

export function parseCategoryNote(fullNote: string | null | undefined): {
	userNote: string;
	settings: CompanionSettings;
} {
	const settings: CompanionSettings = { events: [] };
	if (!fullNote) {
		return { userNote: '', settings };
	}

	let startIdx = fullNote.indexOf(START_MARKER);
	let markerLength = START_MARKER.length;
	if (startIdx === -1) {
		const oldMarker = '--- YNAB Companion App Settings ---';
		startIdx = fullNote.indexOf(oldMarker);
		markerLength = oldMarker.length;
	}
	const endIdx = startIdx !== -1 ? fullNote.indexOf(END_MARKER, startIdx + markerLength) : -1;

	if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
		const userNote = (
			fullNote.slice(0, startIdx) + fullNote.slice(endIdx + END_MARKER.length)
		).trim();
		const settingsBlock = fullNote.slice(startIdx + markerLength, endIdx);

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
				settings.groupNote = groupNoteMatch[1].replace(/\\([\\n])/g, (_, ch) =>
					ch === 'n' ? '\n' : '\\'
				);
				return;
			}

			const groupTargetTypeMatch = line.match(/^\s*Group Target Type\s*:\s*(.*)\s*$/i);
			if (groupTargetTypeMatch) {
				settings.groupTargetType = groupTargetTypeMatch[1].trim() as
					| 'TB'
					| 'TBD'
					| 'MF'
					| 'NEED'
					| null;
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
		});

		settings.events.sort((a, b) => a.month.localeCompare(b.month));
		return { userNote, settings };
	}

	return { userNote: fullNote.trim(), settings };
}

export function formatCategoryNote(userNote: string, settings: CompanionSettings): string {
	const trimmedUser = userNote.trim();
	if (
		settings.events.length === 0 &&
		!settings.groupNote &&
		!settings.groupTargetType &&
		settings.groupTargetAmount == null &&
		!settings.groupTargetMonth &&
		settings.groupTargetNeedsWholeAmount == null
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
		const escapedGroupNote = settings.groupNote.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n');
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

	if (settingsLines.length === 0) {
		return trimmedUser;
	}

	const settingsBlock = `\n\n${START_MARKER}\n${settingsLines.join('\n')}\n${END_MARKER}`;
	return trimmedUser ? `${trimmedUser}${settingsBlock}` : settingsBlock;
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
	groupTargetType: 'TB' | 'TBD' | 'MF' | 'NEED' | null;
	groupTargetAmount: number | null;
	groupTargetMonth: string | null;
	groupTargetNeedsWholeAmount: boolean | null;
}

export function getGroupCompanionSettings(
	groupCategories: Array<{ note?: string | null }>
): GroupCompanionSettings {
	let groupNote = '';
	let groupTargetType: 'TB' | 'TBD' | 'MF' | 'NEED' | null = null;
	let groupTargetAmount: number | null = null;
	let groupTargetMonth: string | null = null;
	let groupTargetNeedsWholeAmount: boolean | null = null;

	for (const cat of groupCategories) {
		const parsed = parseCategoryNote(cat.note);
		if (parsed.settings.groupNote) {
			groupNote = parsed.settings.groupNote;
		}
		if (parsed.settings.groupTargetType) {
			groupTargetType = parsed.settings.groupTargetType;
		}
		if (
			parsed.settings.groupTargetAmount !== undefined &&
			parsed.settings.groupTargetAmount !== null
		) {
			groupTargetAmount = parsed.settings.groupTargetAmount;
		}
		if (parsed.settings.groupTargetMonth) {
			groupTargetMonth = parsed.settings.groupTargetMonth;
		}
		if (
			parsed.settings.groupTargetNeedsWholeAmount !== undefined &&
			parsed.settings.groupTargetNeedsWholeAmount !== null
		) {
			groupTargetNeedsWholeAmount = parsed.settings.groupTargetNeedsWholeAmount;
		}
	}

	return {
		groupNote,
		groupTargetType,
		groupTargetAmount,
		groupTargetMonth,
		groupTargetNeedsWholeAmount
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
