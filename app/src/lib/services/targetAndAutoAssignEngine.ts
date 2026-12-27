import type { Category, MonthlyBudget } from '$lib/db';
import {
	evaluateMathExpression,
	formatCategoryNote,
	formatCurrencyWithSymbol,
	formatMonthHeader,
	generateContinuousMonths,
	getGroupCompanionSettings,
	getPreviousMonthStr,
	getTrailing12Months,
	parseCategoryNote,
	type GroupCompanionSettings
} from '$lib/utils';

export {
	adjustMonthStr,
	cleanPayeeName,
	formatDateDisplay,
	generateContinuousMonths,
	getMonthString,
	getPreviousMonthStr,
	getTrailing12Months
} from '$lib/utils';

export function autoResize(node: HTMLTextAreaElement, _deps?: unknown) {
	let rafId: number | null = null;
	function resize() {
		if (rafId !== null) {
			cancelAnimationFrame(rafId);
		}
		rafId = requestAnimationFrame(() => {
			rafId = null;
			node.style.height = 'auto';
			node.style.height = node.scrollHeight + 'px';
		});
	}
	resize();
	node.addEventListener('input', resize);
	return {
		update(_newDeps?: unknown) {
			resize();
		},
		destroy() {
			if (rafId !== null) {
				cancelAnimationFrame(rafId);
				rafId = null;
			}
			node.removeEventListener('input', resize);
		}
	};
}

export function safeNum(val: unknown): number {
	if (typeof val === 'number') {
		return isNaN(val) ? 0 : val;
	}
	if (typeof val === 'string') {
		const parsed = parseFloat(val);
		return isNaN(parsed) ? 0 : parsed;
	}
	return 0;
}

/**
 * Rounds a currency value to the nearest cent (2 decimal places), eliminating IEEE-754 float drift.
 */
export function roundToCent(val: number): number {
	if (!Number.isFinite(val)) return 0;
	const rounded = (Math.sign(val) * Math.round((Math.abs(val) + Number.EPSILON) * 100)) / 100;
	return rounded === 0 ? 0 : rounded;
}

/**
 * Divides a currency dollar amount across `divisor` months and rounds UP fractional cents,
 * matching YNAB's native target engine (e.g. $100.00 / 3 months = $33.34/month, while $0.87 / 3 = $0.29).
 */
export function ceilToCentFromDivision(amount: number, divisor: number): number {
	if (!isFinite(amount) || isNaN(amount) || amount <= 0) return 0;
	const safeDivisor = Math.max(1, Math.floor(divisor));
	const totalCents = Math.round((amount + Number.EPSILON) * 100);
	if (totalCents <= 0) return 0;
	return Math.ceil(totalCents / safeDivisor) / 100;
}

/**
 * Counts how many times a given weekday (`0` = Sunday .. `6` = Saturday) occurs in `monthStr`,
 * supporting both standard weekly (`frequency === 1`) and every-N-weeks (`frequency > 1`) cadences.
 */
export function countWeekdayOccurrencesInMonth(
	monthStr: string,
	goalDay: number | null | undefined,
	frequency: number | null | undefined = 1,
	anchorDateStr?: string | null
): number {
	if (!monthStr) return 4;
	const [yStr, mStr] = monthStr.split('-');
	const year = parseInt(yStr, 10);
	const month = parseInt(mStr, 10);
	if (isNaN(year) || isNaN(month) || month < 1 || month > 12) return 4;

	const weekday =
		goalDay !== null && goalDay !== undefined && goalDay >= 0 && goalDay <= 6 ? goalDay : 6;
	const freq = frequency && frequency > 1 ? Math.floor(frequency) : 1;
	const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

	if (freq === 1) {
		let count = 4;
		const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
		const extraDays = daysInMonth - 28;
		for (let i = 0; i < extraDays; i++) {
			if ((firstDow + i) % 7 === weekday) {
				count++;
			}
		}
		return count;
	}

	// Multi-week interval (every N weeks): anchor to the first matching weekday on/after anchorDateStr
	let anchorUtcMs: number | null = null;
	if (anchorDateStr) {
		const parts = anchorDateStr.slice(0, 10).split('-').map(Number);
		if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
			const aYear = parts[0];
			const aMonth = parts[1];
			const aDay = parts.length >= 3 && !isNaN(parts[2]) ? parts[2] : 1;
			const baseMs = Date.UTC(aYear, aMonth - 1, aDay);
			const baseDow = new Date(baseMs).getUTCDay();
			const offsetDays = (weekday - baseDow + 7) % 7;
			anchorUtcMs = baseMs + offsetDays * 86_400_000;
		}
	}

	let count = 0;
	for (let d = 1; d <= daysInMonth; d++) {
		const dayMs = Date.UTC(year, month - 1, d);
		if (new Date(dayMs).getUTCDay() !== weekday) continue;
		if (anchorUtcMs === null) {
			anchorUtcMs = dayMs;
		}
		const diffWeeks = Math.round((dayMs - anchorUtcMs) / (7 * 86_400_000));
		if (((diffWeeks % freq) + freq) % freq === 0) {
			count++;
		}
	}
	return count;
}

export function getProgressPiePath(percent: number): string {
	const p = Math.max(0, Math.min(100, percent));
	if (p <= 0) return 'M 0 0';
	if (p >= 100) return 'M 1 0 A 1 1 0 1 1 -0.000001 -1 L 0 0';

	const theta = (p / 100) * 2 * Math.PI;
	const x = Math.cos(theta);
	const y = Math.sin(theta);
	const largeArcFlag = p > 50 ? 1 : 0;
	return `M 1 0 A 1 1 0 ${largeArcFlag} 1 ${x.toFixed(6)} ${y.toFixed(6)} L 0 0`;
}

export function normalizeDateToYMD(dStr?: string | null): string {
	if (!dStr) return '';
	const clean = dStr.trim();
	if (clean.length >= 10) {
		return clean.slice(0, 10);
	}
	if (clean.length === 7 && clean.includes('-')) {
		return `${clean}-01`;
	}
	return clean;
}

export function parseTargetAmount(val: string): number {
	if (!val) return 0;
	const raw = val.trim();
	const directVal = evaluateMathExpression(raw);
	if (directVal !== null && !isNaN(directVal)) return directVal;
	const sanitized = raw.replace(/[^0-9.,'+\-*/() ]/g, '').trim();
	if (!sanitized) return 0;
	const mathVal = evaluateMathExpression(sanitized);
	return mathVal !== null && !isNaN(mathVal) ? mathVal : 0;
}

export function getOrdinal(day: number): string {
	const s = ['th', 'st', 'nd', 'rd'];
	const v = day % 100;
	return day + (s[(v - 20) % 10] || s[v] || s[0]);
}

export interface TargetStatusLike {
	category?: Category;
	category_id?: string;
	hasTarget?: boolean;
	appliesThisMonth?: boolean;
	isGroupTarget?: boolean;
	goal_type?: string | null;
	raw_goal_type?: 'TB' | 'TBD' | 'MF' | 'NEED' | 'CAPPED_MF' | null;
	isCustomTarget?: boolean;
	isCappedTarget?: boolean;
	goal_balance_cap?: number | null;
	goal_target?: number;
	perPeriodTarget?: number;
	periodicBudgetLimit?: number;
	goal_creation_month?: string | null;
	goal_created_on?: string | null;
	goal_target_month?: string | null;
	raw_goal_target_month?: string | null;
	goal_needs_whole_amount?: boolean | null;
	goal_cadence?: number | null;
	goal_cadence_frequency?: number | null;
	goal_day?: number | null;
	creationBalance?: number;
	assigned?: number;
	activity?: number;
	balance?: number;
	prevBalance?: number;
	rollover?: number;
	overallFunded?: number;
	overallLeft?: number;
	required?: number;
	isMet?: boolean;
	isOnTrack?: boolean;
	isTrueBalanceGoal?: boolean;
	isDateBasedNeed?: boolean;
	isRefillGoal?: boolean;
	isBalanceGoal?: boolean;
	needsMore?: number;
	monthlyNeedsMore?: number;
	overallNeedsMore?: number;
	percent?: number;
	isFullyFunded?: boolean;
	isDateBased?: boolean;
	isFutureGoal?: boolean;
	goal_snoozed_at?: string | null;
}

export function getTargetInspectorTexts(status: TargetStatusLike, categories: Category[] = []) {
	const goalType = status.goal_type;
	const targetVal = status.perPeriodTarget ?? status.goal_target ?? 0;
	const needsWhole = !!status.goal_needs_whole_amount;
	const targetMonth = status.goal_target_month || status.raw_goal_target_month;
	const goalDay = status.goal_day;
	const goalCadence = status.goal_cadence ?? 1;
	const goalFreq = status.goal_cadence_frequency ?? 1;

	const formatted = formatCurrencyWithSymbol(targetVal);
	let behavior: string;
	let byDate: string;

	const category = status.category || categories.find((c) => c.category_id === status.category_id);
	const catType = category?.type;

	if (catType === 'creditCardPayment') {
		if (goalType === 'TBD' && targetMonth) {
			behavior = 'Pay Off Balance';
			byDate = `By ${formatMonthHeader(targetMonth)}`;
		} else {
			behavior = `Pay ${formatted} Each Month`;
			byDate = 'Credit Card Payoff Goal';
		}
		return { behavior, byDate };
	}

	if (goalType === 'CAPPED_MF' || status.isCappedTarget) {
		const capFormatted = formatCurrencyWithSymbol(
			status.goal_balance_cap ?? status.goal_target ?? 0
		);
		if (goalCadence === 2) {
			const weekdays = [
				'Sunday',
				'Monday',
				'Tuesday',
				'Wednesday',
				'Thursday',
				'Friday',
				'Saturday'
			];
			const dayName =
				goalDay !== null && goalDay !== undefined && goalDay >= 0 && goalDay <= 6
					? weekdays[goalDay]
					: '';
			behavior = `Set Aside ${formatted} Each Week`;
			byDate = dayName
				? `Up to ${capFormatted} Balance • Every ${dayName}`
				: `Up to ${capFormatted} Balance`;
		} else {
			behavior = `Set Aside ${formatted} Each Month`;
			const dayPart =
				goalDay !== null && goalDay !== undefined && goalDay > 0
					? `By the ${getOrdinal(goalDay)} of the Month`
					: 'By the Last Day of the Month';
			byDate = `Up to ${capFormatted} Balance • ${dayPart}`;
		}
		return { behavior, byDate };
	}

	if (goalType === 'TB') {
		behavior = `Have a Balance of ${formatted}`;
		byDate = 'Target Balance';
		return { behavior, byDate };
	}
	if (goalType === 'TBD') {
		behavior = `Have a Balance of ${formatted}`;
		byDate = targetMonth ? `By ${formatMonthHeader(targetMonth)}` : 'Target Balance';
		return { behavior, byDate };
	}

	const action = needsWhole ? 'Set Aside Another' : 'Refill Up To';

	if (goalCadence === 0) {
		const oneTimeAction = needsWhole ? 'Set Aside' : 'Fill Up To';
		behavior = `${oneTimeAction} ${formatted}`;
		byDate = targetMonth ? `By ${formatMonthHeader(targetMonth)}` : 'Custom Target';
	} else if (goalCadence === 2) {
		const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
		const dayName =
			goalDay !== null && goalDay !== undefined && goalDay >= 0 && goalDay <= 6
				? weekdays[goalDay]
				: '';
		const freqText = goalFreq > 1 ? `Every ${goalFreq} Weeks` : 'Each Week';
		behavior = `${action} ${formatted} ${freqText}`;
		byDate = dayName ? `Every ${dayName}` : 'Weekly Goal';
	} else if (goalCadence === 1) {
		if (goalFreq > 1 || targetMonth) {
			const freqText = goalFreq > 1 ? `Every ${goalFreq} Months` : 'Each Month';
			behavior = `${action} ${formatted} ${freqText}`;
			byDate = targetMonth ? `By ${formatMonthHeader(targetMonth)}` : 'Monthly Goal';
		} else {
			behavior = `${action} ${formatted} Each Month`;
			byDate =
				goalDay !== null && goalDay !== undefined && goalDay > 0
					? `By the ${getOrdinal(goalDay)} of the Month`
					: 'By the Last Day of the Month';
		}
	} else if (goalCadence === 13) {
		const freqText = goalFreq > 1 ? `Every ${goalFreq} Years` : 'Each Year';
		behavior = `${action} ${formatted} ${freqText}`;
		byDate = targetMonth
			? `By ${formatMonthHeader(targetMonth)}`
			: goalFreq > 1
				? 'Multi-Year Goal'
				: 'Yearly Goal';
	} else if (goalCadence === 14) {
		behavior = `${action} ${formatted} Every 2 Years`;
		byDate = targetMonth ? `By ${formatMonthHeader(targetMonth)}` : 'Multi-Year Goal';
	} else if (goalCadence >= 3 && goalCadence <= 12) {
		const monthsInterval = goalCadence - 1;
		const unit = monthsInterval === 1 ? 'Month' : 'Months';
		behavior = `${action} ${formatted} Every ${monthsInterval} ${unit}`;
		byDate = targetMonth ? `By ${formatMonthHeader(targetMonth)}` : 'Multi-Month Goal';
	} else {
		const monthsInterval = getCadenceMonths(goalCadence, goalFreq);
		const unit = monthsInterval === 1 ? 'Month' : 'Months';
		behavior = `${action} ${formatted} Every ${monthsInterval} ${unit}`;
		byDate = targetMonth ? `By ${formatMonthHeader(targetMonth)}` : 'Multi-Month Goal';
	}

	return { behavior, byDate };
}

export function getAvailablePillClass(
	balance: number,
	tStatus: TargetStatusLike | null | undefined,
	isSnoozed: boolean
): string {
	if (balance < -0.005) return 'negative';

	const applies = tStatus?.appliesThisMonth ?? true;
	const hasTarget =
		applies &&
		(tStatus?.hasTarget ??
			!!(tStatus?.goal_type && tStatus.goal_type !== 'NONE' && (tStatus?.goal_target ?? 0) > 0));

	if (hasTarget && !isSnoozed && tStatus) {
		const isOnTrack =
			tStatus.isOnTrack ??
			tStatus.isMet ??
			(tStatus.monthlyNeedsMore ?? tStatus.needsMore ?? 0) <= 0.005;
		if (!isOnTrack) {
			return 'cautious goal';
		}
	}

	if (hasTarget) return 'positive goal';
	if (balance > 0.005) return 'positive';
	return 'zero';
}

export function getAvailableTooltipText(
	category: Category,
	budget: { balance: number; goal_snoozed_at?: string | null },
	tStatus: TargetStatusLike | null | undefined,
	_monthStr: string
): string {
	const formattedBalance = formatCurrencyWithSymbol(budget.balance);

	if (
		!tStatus ||
		!tStatus.goal_type ||
		tStatus.goal_type === 'NONE' ||
		tStatus.hasTarget === false
	) {
		return formattedBalance;
	}

	const totalGoal = tStatus.goal_target ?? category.goal_target ?? 0;
	const monthlyShortfall = tStatus.monthlyNeedsMore ?? tStatus.needsMore ?? 0;
	const isCapped = tStatus.goal_type === 'CAPPED_MF' || !!tStatus.isCappedTarget;
	const isCompleted = isCapped
		? !!(tStatus.isMet || tStatus.isFullyFunded)
		: !!(tStatus.isMet || tStatus.isFullyFunded || (tStatus.percent ?? 0) >= 100);
	const isSnoozed = !!(tStatus.goal_snoozed_at || budget?.goal_snoozed_at);

	let desc = '';
	if (isCompleted) {
		if (isCapped) {
			desc = `You've reached your ${formatCurrencyWithSymbol(totalGoal)} balance cap!`;
		} else if (tStatus.goal_type === 'MF') {
			desc = `You've funded your ${formatCurrencyWithSymbol(totalGoal)} target for the month!`;
		} else if (tStatus.goal_type === 'NEED') {
			desc = tStatus.isDateBased
				? `You've funded your ${formatCurrencyWithSymbol(totalGoal)} target!`
				: `You've funded your ${formatCurrencyWithSymbol(totalGoal)} target for the month!`;
		} else if (tStatus.goal_type === 'TB' || tStatus.goal_type === 'TBD') {
			desc = `You've reached your ${formatCurrencyWithSymbol(totalGoal)} target balance!`;
		}
	} else if (isSnoozed) {
		desc = `Target snoozed for the month.`;
	} else if (monthlyShortfall > 0.005) {
		if (isCapped) {
			desc = `Assign another ${formatCurrencyWithSymbol(monthlyShortfall)} to stay on track for your ${formatCurrencyWithSymbol(totalGoal)} balance cap.`;
		} else if (tStatus.goal_type === 'MF') {
			desc = `Assign another ${formatCurrencyWithSymbol(monthlyShortfall)} to fund your ${formatCurrencyWithSymbol(totalGoal)} target for the month.`;
		} else if (tStatus.goal_type === 'NEED') {
			desc = tStatus.isDateBased
				? `Assign another ${formatCurrencyWithSymbol(monthlyShortfall)} to stay on track for your ${formatCurrencyWithSymbol(totalGoal)} target.`
				: `Assign another ${formatCurrencyWithSymbol(monthlyShortfall)} to fund your ${formatCurrencyWithSymbol(totalGoal)} target for the month.`;
		} else if (tStatus.goal_type === 'TB') {
			desc = `Assign another ${formatCurrencyWithSymbol(monthlyShortfall)} to reach your ${formatCurrencyWithSymbol(totalGoal)} target balance.`;
		} else if (tStatus.goal_type === 'TBD') {
			desc = `Assign another ${formatCurrencyWithSymbol(monthlyShortfall)} to stay on track for your ${formatCurrencyWithSymbol(totalGoal)} target balance.`;
		}
	} else {
		if (isCapped) {
			desc = `You're on track toward your ${formatCurrencyWithSymbol(totalGoal)} balance cap.`;
		} else {
			desc =
				tStatus.isDateBased && tStatus.goal_target_month
					? `You're on track to fund your ${formatCurrencyWithSymbol(totalGoal)} target by ${formatMonthHeader(tStatus.goal_target_month)}.`
					: `You're on track to fund your ${formatCurrencyWithSymbol(totalGoal)} target.`;
		}
	}

	return desc ? `${formattedBalance} ${desc}` : formattedBalance;
}

export function getNextMonthStr(monthStr: string): string {
	const [yStr, mStr, dStr] = monthStr.split('-');
	let y = parseInt(yStr, 10);
	let m = parseInt(mStr, 10);
	m++;
	if (m > 12) {
		m = 1;
		y++;
	}
	const hasDay = dStr !== undefined;
	return hasDay ? `${y}-${String(m).padStart(2, '0')}-01` : `${y}-${String(m).padStart(2, '0')}`;
}

/**
 * Converts YNAB's `goal_cadence` (0..14) and `goal_cadence_frequency` into a month interval:
 *   0  -> 0 (one-time / non-repeating target)
 *   1  -> 1 * frequency (monthly or custom every N months)
 *   2  -> 1 (weekly cadence evaluated per calendar month)
 *   3..12 -> cadence - 1 months (legacy fixed presets: 3 = Every 2 Months .. 12 = Every 11 Months)
 *   13 -> 12 * frequency (yearly or custom every N years)
 *   14 -> 24 (legacy biennial preset: Every 2 Years)
 */
export function getCadenceMonths(
	goal_cadence: number | null | undefined,
	goal_cadence_frequency: number | null | undefined
): number {
	const cadence = goal_cadence ?? 1;
	const frequency = Math.max(1, goal_cadence_frequency ?? 1);

	if (cadence === 0) {
		return 0;
	}
	if (cadence === 1) {
		return frequency;
	}
	if (cadence === 2) {
		return 1;
	}
	if (cadence >= 3 && cadence <= 12) {
		return cadence - 1;
	}
	if (cadence === 13) {
		return 12 * frequency;
	}
	if (cadence === 14) {
		return 24;
	}

	return 12 * frequency;
}

export function getCycleStartMonth(targetMonthStr: string, cadenceMonths: number): string {
	const safeCadence = Math.max(1, cadenceMonths);
	const [yStr, mStr] = targetMonthStr.split('-');
	let y = parseInt(yStr, 10);
	let m = parseInt(mStr, 10);
	m -= safeCadence - 1;
	while (m < 1) {
		m += 12;
		y--;
	}
	return `${y}-${String(m).padStart(2, '0')}-01`;
}

function normalizeMonthStart(dateOrMonth?: string | null): string | null {
	if (!dateOrMonth || typeof dateOrMonth !== 'string') return null;
	const trimmed = dateOrMonth.trim();
	if (trimmed.length < 7) return null;
	const ym = trimmed.slice(0, 7);
	if (!/^\d{4}-\d{2}$/.test(ym)) return null;
	return `${ym}-01`;
}

/**
 * Returns true if the category has an active native YNAB target (`goal_type` + positive target or CC payoff).
 */
export function hasNativeCategoryTarget(
	category: Category,
	budgetForMonth?: MonthlyBudget
): boolean {
	const rawCategoryTarget =
		category.goal_target !== null && category.goal_target !== undefined
			? typeof category.goal_target === 'number' && !isNaN(category.goal_target)
				? category.goal_target
				: typeof category.goal_target === 'string'
					? parseFloat(category.goal_target) || 0
					: null
			: null;

	const mcbcTarget =
		budgetForMonth &&
		budgetForMonth.goal_target !== null &&
		budgetForMonth.goal_target !== undefined
			? safeNum(budgetForMonth.goal_target)
			: null;

	const isCreditCardPayment = category.type === 'creditCardPayment';
	return !!(
		category.goal_type &&
		((rawCategoryTarget !== null && rawCategoryTarget > 0) ||
			(mcbcTarget !== null && mcbcTarget > 0) ||
			(isCreditCardPayment &&
				(rawCategoryTarget !== null ||
					(budgetForMonth?.goal_under_funded !== null &&
						budgetForMonth?.goal_under_funded !== undefined))))
	);
}

/**
 * Unified, single-source-of-truth target calculation engine shared across:
 *   1. Budget grid cells & progress bars (`computeCellTargetStatusEngine`)
 *   2. Category Inspector panel (`computeInspectorTargetStatusEngine`)
 *   3. Auto-Assign ("Underfunded" & "Reduce Overfunding") (`calculateAutoAssignEngine`)
 */
export function computeUnifiedTargetStatus(
	category: Category,
	monthStr: string,
	budgetLookupMap: Map<string, MonthlyBudget>
) {
	const {
		goal_type,
		goal_target,
		goal_creation_month,
		goal_created_on,
		goal_target_month,
		goal_needs_whole_amount,
		goal_cadence,
		goal_cadence_frequency,
		goal_day,
		category_id
	} = category;

	const normalizedViewMonth = normalizeMonthStart(monthStr) || monthStr;
	const viewYm = normalizedViewMonth.slice(0, 7);

	const budgetForMonth =
		budgetLookupMap.get(`${category_id}_${monthStr}`) ||
		budgetLookupMap.get(`${category_id}_${normalizedViewMonth}`);
	const assigned = budgetForMonth ? safeNum(budgetForMonth.budgeted) : 0;
	const activity = budgetForMonth ? safeNum(budgetForMonth.activity) : 0;
	const balance = budgetForMonth ? safeNum(budgetForMonth.balance) : 0;

	const prevMonth = getPreviousMonthStr(normalizedViewMonth);
	const prevBudget = budgetLookupMap.get(`${category_id}_${prevMonth}`);
	const prevBalance = prevBudget ? safeNum(prevBudget.balance) : 0;

	const rawCategoryTarget =
		goal_target !== null && goal_target !== undefined
			? typeof goal_target === 'number' && !isNaN(goal_target)
				? goal_target
				: typeof goal_target === 'string'
					? parseFloat(goal_target) || 0
					: null
			: null;

	const mcbcTarget =
		budgetForMonth &&
		budgetForMonth.goal_target !== null &&
		budgetForMonth.goal_target !== undefined
			? safeNum(budgetForMonth.goal_target)
			: null;

	const isCreditCardPayment = category.type === 'creditCardPayment';
	const hasTarget = hasNativeCategoryTarget(category, budgetForMonth);

	// Cash rolled over into the viewed month (negative overspending never rolls forward in YNAB)
	const currentRollover = Math.max(0, roundToCent(balance - assigned - activity));

	// Note-backed custom target (only active when no native YNAB target is present)
	if (!hasTarget) {
		const customTarget = parseCategoryNote(category.note).settings.customTarget ?? null;
		if (
			customTarget &&
			customTarget.type === 'CAPPED_MF' &&
			customTarget.amount > 0 &&
			customTarget.cap > 0
		) {
			const normalizedCustomStart = normalizeMonthStart(customTarget.startMonth ?? null);
			const appliesThisMonth =
				!normalizedCustomStart || viewYm.localeCompare(normalizedCustomStart.slice(0, 7)) >= 0;

			const perPeriodTarget = roundToCent(customTarget.amount);
			const capAmount = roundToCent(customTarget.cap);
			const resolvedCadence = customTarget.cadence === 'weekly' ? 2 : 1;
			const resolvedDay =
				customTarget.cadence === 'weekly'
					? typeof customTarget.day === 'number' && customTarget.day >= 0 && customTarget.day <= 6
						? customTarget.day
						: 6
					: typeof customTarget.day === 'number' && customTarget.day >= 1 && customTarget.day <= 31
						? customTarget.day
						: null;

			const periodicBudgetLimit =
				resolvedCadence === 2
					? roundToCent(
							perPeriodTarget *
								countWeekdayOccurrencesInMonth(
									normalizedViewMonth,
									resolvedDay,
									1,
									normalizedCustomStart
								)
						)
					: perPeriodTarget;

			let manualRequired = 0;
			let overallFunded = 0;
			let overallLeft = 0;
			let monthlyNeedsMore = 0;
			let isOnTrack = false;
			let isMet = false;
			let percent = 0;

			if (appliesThisMonth) {
				const capShortfallAtStart = Math.max(0, roundToCent(capAmount - currentRollover));
				manualRequired = Math.min(periodicBudgetLimit, capShortfallAtStart);
				overallFunded = Math.max(0, roundToCent(currentRollover + assigned));
				overallLeft = Math.max(0, roundToCent(capAmount - overallFunded));
				monthlyNeedsMore = Math.min(
					Math.max(0, roundToCent(manualRequired - assigned)),
					overallLeft
				);
				isOnTrack = monthlyNeedsMore <= 0.005;
				isMet = overallLeft <= 0.005;
				percent =
					capAmount > 0
						? Math.max(0, Math.min(100, Math.floor((overallFunded / capAmount) * 100 + 1e-6)))
						: isMet
							? 100
							: 0;
				if (isMet && percent < 100) {
					percent = 100;
				}
			}

			const isCustomSnoozed = !!customTarget.snoozedMonths?.includes(viewYm);
			const goalSnoozedAt = isCustomSnoozed ? `${viewYm}-01T00:00:00.000Z` : null;

			return {
				category,
				category_id,
				hasTarget: true,
				appliesThisMonth,
				isGroupTarget: false,
				isCustomTarget: true,
				isCappedTarget: true,
				goal_type: 'CAPPED_MF' as const,
				raw_goal_type: 'CAPPED_MF' as const,
				goal_target: capAmount,
				goal_balance_cap: capAmount,
				perPeriodTarget,
				periodicBudgetLimit,
				goal_creation_month: normalizedCustomStart,
				goal_created_on: normalizedCustomStart,
				goal_target_month: null,
				raw_goal_target_month: null,
				goal_needs_whole_amount: true,
				goal_cadence: resolvedCadence,
				goal_cadence_frequency: 1,
				goal_day: resolvedDay,
				creationBalance: 0,
				assigned,
				activity,
				balance,
				prevBalance,
				rollover: currentRollover,
				overallFunded,
				overallLeft,
				required: manualRequired,
				isMet,
				isOnTrack,
				isTrueBalanceGoal: false,
				isDateBasedNeed: false,
				isRefillGoal: false,
				isBalanceGoal: true,
				needsMore: overallLeft,
				monthlyNeedsMore,
				overallNeedsMore: overallLeft,
				percent,
				isFullyFunded: isMet,
				isDateBased: false,
				isFutureGoal: false,
				goal_snoozed_at: goalSnoozedAt
			};
		}
	}

	const rawCreationStr = goal_creation_month || goal_created_on || null;
	const normalizedCreationMonth = normalizeMonthStart(rawCreationStr);
	const appliesThisMonth =
		hasTarget &&
		(!normalizedCreationMonth || viewYm.localeCompare(normalizedCreationMonth.slice(0, 7)) >= 0);

	// Per-period target entered by user (e.g. $50/week on Weekly, $1,200/year on Yearly)
	const perPeriodTarget = rawCategoryTarget ?? mcbcTarget ?? 0;

	// Effective target ceiling for the viewed month/cycle (e.g. $200 or $250 on Weekly; overall target ceiling otherwise).
	// Never overwrite with mcbc.goal_target, which is YNAB's 1-month required assignment rather than the overall target ceiling.
	let effectiveTarget = roundToCent(perPeriodTarget);
	if (hasTarget && goal_cadence === 2) {
		const occurrences = countWeekdayOccurrencesInMonth(
			normalizedViewMonth,
			goal_day,
			goal_cadence_frequency,
			goal_created_on || goal_creation_month
		);
		effectiveTarget = roundToCent(perPeriodTarget * occurrences);
	}

	// Resolve active cycle due month for date-based targets
	const normalizedRawTargetMonth = normalizeMonthStart(goal_target_month);
	let activeTargetMonthStr: string | null = normalizedRawTargetMonth;
	let isDateBased = false;

	if (normalizedRawTargetMonth && goal_cadence !== 2) {
		const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
		const [selY, selM] = normalizedViewMonth.split('-').map(Number);
		const [tgtY, tgtM] = normalizedRawTargetMonth.split('-').map(Number);
		if (!isNaN(selY) && !isNaN(selM) && !isNaN(tgtY) && !isNaN(tgtM)) {
			isDateBased = true;
			if (cadenceMonths > 0) {
				let recurY = tgtY;
				let recurM = tgtM;
				while ((recurY - selY) * 12 + (recurM - selM) < 0) {
					recurM += cadenceMonths;
					while (recurM > 12) {
						recurM -= 12;
						recurY += 1;
					}
				}
				activeTargetMonthStr = `${recurY}-${String(recurM).padStart(2, '0')}-01`;
			} else {
				// cadence === 0: one-time target does not advance past its due month
				activeTargetMonthStr = normalizedRawTargetMonth;
			}
		}
	}

	// Cash rolled over into the viewed month (already computed above)

	let manualRequired = 0;
	let overallFunded = 0;
	let overallLeft = 0;
	let creationBalance = 0;
	let hasFullCycleHistory = true;

	if (appliesThisMonth && effectiveTarget > 0) {
		if (isDateBased && activeTargetMonthStr) {
			const [selY, selM] = normalizedViewMonth.split('-').map(Number);
			const [tgtY, tgtM] = activeTargetMonthStr.split('-').map(Number);
			const monthsDiffSigned = (tgtY - selY) * 12 + (tgtM - selM);

			if (goal_type === 'NEED') {
				if (monthsDiffSigned < 0) {
					// Viewing a month strictly after a non-repeating (cadence === 0) NEED target
					manualRequired = 0;
					overallFunded = effectiveTarget;
					overallLeft = 0;
				} else {
					const diffMonths = monthsDiffSigned + 1;
					const cadenceMonths = getCadenceMonths(goal_cadence, goal_cadence_frequency);
					const rawCycleStart =
						cadenceMonths > 0
							? getCycleStartMonth(activeTargetMonthStr, cadenceMonths)
							: normalizedCreationMonth || normalizedViewMonth;

					// Clamp cycle start to goal_creation_month so pre-creation assignments are never counted
					const effectiveCycleStart =
						normalizedCreationMonth &&
						rawCycleStart.slice(0, 7).localeCompare(normalizedCreationMonth.slice(0, 7)) < 0
							? normalizedCreationMonth
							: rawCycleStart;

					let preCycleBalance: number;
					if (effectiveCycleStart.slice(0, 7) === viewYm) {
						preCycleBalance = currentRollover;
					} else {
						const prevCycleMonth = getPreviousMonthStr(effectiveCycleStart);
						const prevCycleBudget = budgetLookupMap.get(`${category_id}_${prevCycleMonth}`);
						if (!prevCycleBudget && !budgetLookupMap.has(`${category_id}_${effectiveCycleStart}`)) {
							hasFullCycleHistory = false;
						}
						preCycleBalance = Math.max(0, prevCycleBudget ? safeNum(prevCycleBudget.balance) : 0);
					}

					let cycleStartingRollover = 0;
					if (!goal_needs_whole_amount) {
						cycleStartingRollover = preCycleBalance;
					} else {
						creationBalance = preCycleBalance;
					}

					let assignedPrior = 0;
					let loopMonth = effectiveCycleStart;
					let safety = 0;
					while (loopMonth.slice(0, 7).localeCompare(viewYm) < 0 && safety < 240) {
						const loopBudget = budgetLookupMap.get(`${category_id}_${loopMonth}`);
						if (!loopBudget) {
							hasFullCycleHistory = false;
						}
						assignedPrior += loopBudget ? safeNum(loopBudget.budgeted) : 0;
						loopMonth = getNextMonthStr(loopMonth);
						safety++;
					}

					const fundedPrior = roundToCent(cycleStartingRollover + assignedPrior);
					const remainingToFund = Math.max(0, roundToCent(effectiveTarget - fundedPrior));
					manualRequired = ceilToCentFromDivision(remainingToFund, diffMonths);
					overallFunded = Math.max(0, roundToCent(fundedPrior + assigned));
					overallLeft = Math.max(0, roundToCent(effectiveTarget - overallFunded));
				}
			} else {
				// TBD (or TB with date): balance target spread across remaining months using cent ceiling
				const diffMonths = Math.max(1, monthsDiffSigned + 1);
				const neededAmount = Math.max(
					0,
					roundToCent(effectiveTarget - (currentRollover + activity))
				);
				manualRequired = ceilToCentFromDivision(neededAmount, diffMonths);
				overallFunded = Math.max(0, roundToCent(balance));
				overallLeft = Math.max(0, roundToCent(effectiveTarget - overallFunded));
			}
		} else {
			switch (goal_type) {
				case 'MF':
					manualRequired = roundToCent(effectiveTarget);
					overallFunded = Math.max(0, roundToCent(assigned));
					overallLeft = Math.max(0, roundToCent(effectiveTarget - overallFunded));
					break;
				case 'NEED':
					if (goal_needs_whole_amount) {
						manualRequired = roundToCent(effectiveTarget);
						overallFunded = Math.max(0, roundToCent(assigned));
						overallLeft = Math.max(0, roundToCent(effectiveTarget - overallFunded));
					} else {
						manualRequired = Math.max(0, roundToCent(effectiveTarget - currentRollover));
						overallFunded = Math.max(0, roundToCent(currentRollover + assigned));
						overallLeft = Math.max(0, roundToCent(effectiveTarget - overallFunded));
					}
					break;
				case 'TB':
				case 'TBD':
					manualRequired = Math.max(0, roundToCent(effectiveTarget - (currentRollover + activity)));
					overallFunded = Math.max(0, roundToCent(balance));
					overallLeft = Math.max(0, roundToCent(effectiveTarget - overallFunded));
					break;
				default:
					manualRequired = 0;
					overallFunded = 0;
					overallLeft = 0;
					break;
			}
		}
	}

	const isSnoozed = !!budgetForMonth?.goal_snoozed_at;
	// Fall back to YNAB's authoritative mcbc fields when a multi-month cycle started before our loaded budget
	// horizon OR for creditCardPayment targets (whose payoff math depends on the linked card account balance).
	const hasAuthoritativeMcbc =
		(!hasFullCycleHistory || isCreditCardPayment) &&
		appliesThisMonth &&
		!!budgetForMonth &&
		budgetForMonth.goal_under_funded !== null &&
		budgetForMonth.goal_under_funded !== undefined &&
		!(budgetForMonth as MonthlyBudget & { _scheduledAdjusted?: boolean })._scheduledAdjusted;

	let required = manualRequired;
	let monthlyNeedsMore = appliesThisMonth ? Math.max(0, roundToCent(manualRequired - assigned)) : 0;
	let isOnTrack = appliesThisMonth ? monthlyNeedsMore <= 0.005 : false;

	if (hasAuthoritativeMcbc && !isSnoozed) {
		const rawUnderFunded = roundToCent(safeNum(budgetForMonth!.goal_under_funded));
		if (rawUnderFunded > 0.005) {
			required = roundToCent(assigned + rawUnderFunded);
			monthlyNeedsMore = rawUnderFunded;
			isOnTrack = false;
		} else {
			required =
				manualRequired > 0
					? Math.min(manualRequired, Math.max(0, assigned))
					: isCreditCardPayment && effectiveTarget <= 0
						? mcbcTarget !== null && mcbcTarget > 0
							? Math.min(mcbcTarget, Math.max(0, assigned))
							: Math.max(0, assigned)
						: 0;
			monthlyNeedsMore = 0;
			isOnTrack = true;
		}
		if (
			budgetForMonth!.goal_overall_funded !== null &&
			budgetForMonth!.goal_overall_funded !== undefined
		) {
			overallFunded = Math.max(0, roundToCent(safeNum(budgetForMonth!.goal_overall_funded)));
		}
		if (
			budgetForMonth!.goal_overall_left !== null &&
			budgetForMonth!.goal_overall_left !== undefined
		) {
			overallLeft = Math.max(0, roundToCent(safeNum(budgetForMonth!.goal_overall_left)));
		}
	}

	const isTrueBalanceGoal = goal_type === 'TB' || goal_type === 'TBD';
	const isDateBasedNeed = goal_type === 'NEED' && isDateBased;
	const isRefillGoal = goal_type === 'NEED' && goal_needs_whole_amount === false && !isDateBased;
	// Goals whose Inspector breakdown tracks cumulative target (TB, TBD, and multi-month/date NEED)
	const isBalanceGoal = isTrueBalanceGoal || isDateBasedNeed;
	const isDynamicCreditCardPayoff = isCreditCardPayment && effectiveTarget <= 0;

	const overallNeedsMore = appliesThisMonth
		? isDynamicCreditCardPayoff
			? hasAuthoritativeMcbc &&
				budgetForMonth!.goal_overall_left !== null &&
				budgetForMonth!.goal_overall_left !== undefined
				? overallLeft
				: monthlyNeedsMore
			: isTrueBalanceGoal
				? Math.max(0, roundToCent(effectiveTarget - Math.max(0, balance)))
				: isDateBasedNeed
					? overallLeft
					: monthlyNeedsMore
		: 0;

	const isMet = appliesThisMonth
		? isDynamicCreditCardPayoff
			? isOnTrack && overallNeedsMore <= 0.005
			: isTrueBalanceGoal
				? Math.round(balance * 100) >= Math.round(effectiveTarget * 100)
				: isDateBasedNeed
					? overallNeedsMore <= 0.005
					: isOnTrack
		: false;

	const isFullyFunded = isMet;

	// Floor percentage so 99.6% never masquerades as 100% while still underfunded
	let calculatedPercent = 0;
	if (appliesThisMonth) {
		if (isTrueBalanceGoal) {
			calculatedPercent =
				effectiveTarget > 0
					? Math.max(
							0,
							Math.min(100, Math.floor((Math.max(0, balance) / effectiveTarget) * 100 + 1e-6))
						)
					: isDynamicCreditCardPayoff && required > 0
						? Math.max(
								0,
								Math.min(100, Math.floor((Math.max(0, assigned) / required) * 100 + 1e-6))
							)
						: isMet
							? 100
							: 0;
		} else if (goal_type === 'NEED') {
			calculatedPercent =
				effectiveTarget > 0
					? Math.max(0, Math.min(100, Math.floor((overallFunded / effectiveTarget) * 100 + 1e-6)))
					: isMet
						? 100
						: 0;
		} else {
			calculatedPercent =
				required > 0
					? Math.max(0, Math.min(100, Math.floor((Math.max(0, assigned) / required) * 100 + 1e-6)))
					: isMet
						? 100
						: 0;
		}
	}

	let percent = calculatedPercent;
	if (
		hasAuthoritativeMcbc &&
		!isSnoozed &&
		budgetForMonth!.goal_percentage_complete !== null &&
		budgetForMonth!.goal_percentage_complete !== undefined
	) {
		const rawPct = safeNum(budgetForMonth!.goal_percentage_complete);
		percent =
			rawPct > 0
				? Math.max(0, Math.min(100, Math.floor(rawPct + 1e-6)))
				: isMet
					? 100
					: calculatedPercent;
	} else if (isMet && percent < 100) {
		percent = 100;
	}

	const isFutureGoal = !!(
		isDateBased &&
		activeTargetMonthStr &&
		viewYm.localeCompare(activeTargetMonthStr.slice(0, 7)) < 0
	);

	return {
		category,
		category_id,
		hasTarget,
		appliesThisMonth,
		isGroupTarget: false,
		isCustomTarget: false,
		isCappedTarget: false,
		goal_type: hasTarget && goal_type ? goal_type : 'NONE',
		raw_goal_type: goal_type ?? null,
		goal_target: effectiveTarget,
		goal_balance_cap: null as number | null,
		perPeriodTarget,
		periodicBudgetLimit: effectiveTarget,
		goal_creation_month: goal_creation_month ?? null,
		goal_created_on: goal_created_on || goal_creation_month || null,
		goal_target_month: activeTargetMonthStr,
		raw_goal_target_month: goal_target_month ?? null,
		goal_needs_whole_amount: goal_needs_whole_amount ?? false,
		goal_cadence: goal_cadence ?? null,
		goal_cadence_frequency: goal_cadence_frequency ?? null,
		goal_day: goal_day ?? null,
		creationBalance,
		assigned,
		activity,
		balance,
		prevBalance,
		rollover: currentRollover,
		overallFunded,
		overallLeft,
		required,
		isMet,
		isOnTrack,
		isTrueBalanceGoal,
		isDateBasedNeed,
		isRefillGoal,
		isBalanceGoal,
		needsMore: isBalanceGoal ? overallNeedsMore : monthlyNeedsMore,
		monthlyNeedsMore,
		overallNeedsMore,
		percent,
		isFullyFunded,
		isDateBased,
		isFutureGoal,
		goal_snoozed_at: budgetForMonth?.goal_snoozed_at || null
	};
}

export function computeCellTargetStatusEngine(
	category: Category,
	monthStr: string,
	categories: Category[],
	budgetLookupMap: Map<string, MonthlyBudget>,
	groupSettingsMap?: Map<string, GroupCompanionSettings>
) {
	let groupSettings = groupSettingsMap?.get(category.group_id);
	if (!groupSettings) {
		const groupCats = categories.filter(
			(c) => c.group_id === category.group_id && !c.hidden && !c.deleted
		);
		groupSettings = getGroupCompanionSettings(groupCats);
	}
	if (groupSettings.groupTargetType) {
		return null;
	}

	const unified = computeUnifiedTargetStatus(category, monthStr, budgetLookupMap);

	if (!unified.hasTarget) {
		return {
			hasTarget: false,
			isGroupTarget: false,
			isCustomTarget: false,
			isCappedTarget: false,
			goal_type: 'NONE',
			goal_target: 0,
			goal_balance_cap: null as number | null,
			perPeriodTarget: 0,
			isMet: true,
			isOnTrack: true,
			percent: 0,
			isFutureGoal: false,
			isFullyFunded: true,
			assigned: unified.assigned,
			balance: unified.balance,
			required: 0,
			needsMore: 0,
			monthlyNeedsMore: 0,
			goal_needs_whole_amount: false,
			goal_snoozed_at: null as string | null
		};
	}

	// Before target creation month, cell renders as having no active target
	if (!unified.appliesThisMonth) {
		return null;
	}

	return {
		...unified,
		// Cell progress bar and cell tooltip always display this month's funding shortfall
		needsMore: unified.monthlyNeedsMore
	};
}

export function computeInspectorTargetStatusEngine(
	category: Category,
	monthStr: string,
	budgetLookupMap: Map<string, MonthlyBudget>
) {
	const unified = computeUnifiedTargetStatus(category, monthStr, budgetLookupMap);
	return {
		...unified,
		goal_type: unified.raw_goal_type
	};
}

export function calculateAutoAssignEngine(
	catId: string,
	monthStr: string,
	option: string,
	categories: Category[],
	budgetLookupMap: Map<string, MonthlyBudget>,
	rawMonthlyBudgetsMap: Map<string, MonthlyBudget>,
	groupSettingsMap?: Map<string, GroupCompanionSettings>
): number {
	const category = categories.find((c) => c.category_id === catId);
	if (!category) return 0;

	const prevMonth = getPreviousMonthStr(monthStr);

	if (option === 'reset_assigned') {
		return 0;
	}

	if (option === 'reset_available') {
		const currBudget = budgetLookupMap.get(`${catId}_${monthStr}`);
		if (currBudget) {
			return roundToCent(safeNum(currBudget.budgeted) - safeNum(currBudget.balance));
		}
		const prevBudget = budgetLookupMap.get(`${catId}_${prevMonth}`);
		const prevBalance = prevBudget ? Math.max(0, safeNum(prevBudget.balance)) : 0;
		return roundToCent(-prevBalance);
	}

	if (option === 'reduce_overfunding' || option === 'underfunded') {
		let groupSettings = groupSettingsMap?.get(category.group_id);
		if (!groupSettings) {
			const groupCats = categories.filter(
				(c) => c.group_id === category.group_id && !c.hidden && !c.deleted
			);
			groupSettings = getGroupCompanionSettings(groupCats);
		}
		const hasGroupTarget = !!groupSettings.groupTargetType;
		const unified = computeUnifiedTargetStatus(category, monthStr, budgetLookupMap);

		if (option === 'underfunded') {
			const overspending = unified.balance < -0.005 ? roundToCent(-unified.balance) : 0;
			if (
				hasGroupTarget ||
				!unified.hasTarget ||
				!unified.appliesThisMonth ||
				unified.goal_snoozed_at
			) {
				return overspending;
			}
			return Math.max(unified.monthlyNeedsMore, overspending);
		}

		if (
			hasGroupTarget ||
			!unified.hasTarget ||
			!unified.appliesThisMonth ||
			unified.goal_snoozed_at
		) {
			return 0;
		}

		// reduce_overfunding: reduce current month's budgeted down to required, capped by available balance
		return Math.min(
			Math.max(0, roundToCent(unified.assigned - unified.required)),
			Math.max(0, roundToCent(unified.balance))
		);
	}

	if (option === 'assigned_last') {
		const prevBudget = budgetLookupMap.get(`${catId}_${prevMonth}`);
		return prevBudget ? roundToCent(safeNum(prevBudget.budgeted)) : 0;
	}

	if (option === 'spent_last') {
		const prevBudget = budgetLookupMap.get(`${catId}_${prevMonth}`);
		return prevBudget ? Math.max(0, roundToCent(-safeNum(prevBudget.activity))) : 0;
	}

	if (option === 'avg_assigned') {
		const trailing = getTrailing12Months(monthStr);
		let sum = 0;
		let count = 0;
		for (const m of trailing) {
			const key = `${catId}_${m}`;
			const rawB = rawMonthlyBudgetsMap.get(key) as
				| (MonthlyBudget & { _syntheticFutureRollover?: boolean })
				| undefined;
			if (rawB && !rawB._syntheticFutureRollover) {
				const b = budgetLookupMap.get(key);
				sum += b ? safeNum(b.budgeted) : 0;
				count++;
			}
		}
		if (count === 0) return 0;
		return roundToCent(sum / count);
	}

	if (option === 'avg_spent') {
		const trailing = getTrailing12Months(monthStr);
		let sum = 0;
		let count = 0;
		for (const m of trailing) {
			const key = `${catId}_${m}`;
			const rawB = rawMonthlyBudgetsMap.get(key) as
				| (MonthlyBudget & { _syntheticFutureRollover?: boolean })
				| undefined;
			if (rawB && !rawB._syntheticFutureRollover) {
				const b = budgetLookupMap.get(key);
				sum += b ? -safeNum(b.activity) : 0;
				count++;
			}
		}
		if (count === 0) return 0;
		return Math.max(0, roundToCent(sum / count));
	}

	return 0;
}

export interface RemainingRtaCategoryItem {
	categoryId: string;
	categoryName: string;
	currentAssigned: number;
}

export interface RemainingRtaUpdate {
	categoryId: string;
	categoryName: string;
	newBudgeted: number;
}

/**
 * Computes budget updates to assign a remaining RTA (or Rollover RTA) amount to one
 * or more categories, or deduct it when negative (clamping each category to >= 0).
 */
export function computeRemainingRtaUpdates(
	catItems: RemainingRtaCategoryItem[],
	rtaAmount: number
): { updates: RemainingRtaUpdate[]; totalDelta: number } {
	const roundedRta = roundToCent(safeNum(rtaAmount));
	if (catItems.length === 0 || Math.abs(roundedRta) < 0.005) {
		return { updates: [], totalDelta: 0 };
	}

	const updates: RemainingRtaUpdate[] = [];
	let totalDelta = 0;

	if (roundedRta > 0) {
		const totalCents = Math.round(roundedRta * 100);
		const baseCents = Math.floor(totalCents / catItems.length);
		const remainderCents = totalCents - baseCents * catItems.length;

		for (let i = 0; i < catItems.length; i++) {
			const item = catItems[i];
			const shareCents = baseCents + (i < remainderCents ? 1 : 0);
			if (shareCents <= 0) continue;
			const share = shareCents / 100;
			const newBudgeted = roundToCent(safeNum(item.currentAssigned) + share);
			updates.push({
				categoryId: item.categoryId,
				categoryName: item.categoryName,
				newBudgeted
			});
			totalDelta = roundToCent(totalDelta + (newBudgeted - safeNum(item.currentAssigned)));
		}

		return { updates, totalDelta };
	}

	// Negative RTA: deduct sequentially, clamping each category's assigned value to >= 0
	let remainingToDeduct = Math.abs(roundedRta);
	for (const item of catItems) {
		if (remainingToDeduct < 0.005) break;
		const currentAssigned = roundToCent(safeNum(item.currentAssigned));
		if (currentAssigned <= 0) continue;
		const deduction = roundToCent(Math.min(currentAssigned, remainingToDeduct));
		if (deduction < 0.005) continue;
		const newBudgeted = Math.max(0, roundToCent(currentAssigned - deduction));
		const actualDelta = roundToCent(newBudgeted - currentAssigned);
		if (Math.abs(actualDelta) < 0.005) continue;
		updates.push({
			categoryId: item.categoryId,
			categoryName: item.categoryName,
			newBudgeted
		});
		totalDelta = roundToCent(totalDelta + actualDelta);
		remainingToDeduct = roundToCent(remainingToDeduct - deduction);
	}

	return { updates, totalDelta };
}

/**
 * Computes the new total budget and delta for a group-budgeted group when applying
 * remaining RTA (or Rollover RTA). Negative RTA deducts down to 0, but never adds
 * money when `currentlyAssigned <= 0`.
 */
export function computeGroupBudgetedRemainingRta(
	currentlyAssigned: number,
	rtaAmount: number
): { newTotalBudget: number; delta: number } {
	const assigned = roundToCent(safeNum(currentlyAssigned));
	const rta = roundToCent(safeNum(rtaAmount));
	if (Math.abs(rta) < 0.005) {
		return { newTotalBudget: assigned, delta: 0 };
	}
	if (rta > 0) {
		const newTotalBudget = roundToCent(assigned + rta);
		return { newTotalBudget, delta: rta };
	}
	if (assigned <= 0) {
		return { newTotalBudget: assigned, delta: 0 };
	}
	const newTotalBudget = Math.max(0, roundToCent(assigned + rta));
	const delta = roundToCent(newTotalBudget - assigned);
	return { newTotalBudget, delta };
}

export type GroupTargetStatus = ReturnType<typeof computeUnifiedTargetStatus>;

/**
 * Builds an aggregated `MonthlyBudget` map for a category group keyed by
 * `__group_${groupId}__${monthStr}` across the supplied months.
 */
export function buildGroupAggregateBudgetMap(
	groupId: string,
	groupCats: Category[],
	months: Iterable<string>,
	budgetLookupMap: Map<string, MonthlyBudget>,
	snoozedMonths?: string[]
): Map<string, MonthlyBudget> {
	const virtualCategoryId = `__group_${groupId}__`;
	const activeCats = groupCats.filter((c) => !c.hidden && !c.deleted);
	const snoozedSet = snoozedMonths?.length ? new Set(snoozedMonths) : null;
	const map = new Map<string, MonthlyBudget>();

	for (const rawMonth of months) {
		const mStr = normalizeMonthStart(rawMonth) || rawMonth;
		const key = `${virtualCategoryId}_${mStr}`;
		if (map.has(key)) continue;

		let budgeted = 0;
		let activity = 0;
		let balance = 0;

		for (const cat of activeCats) {
			const b = budgetLookupMap.get(`${cat.category_id}_${mStr}`);
			if (!b) continue;
			budgeted += safeNum(b.budgeted);
			activity += safeNum(b.activity);
			balance += safeNum(b.balance);
		}

		const isSnoozed = snoozedSet ? snoozedSet.has(mStr.slice(0, 7)) : false;
		map.set(key, {
			category_id: virtualCategoryId,
			month: mStr,
			budgeted: roundToCent(budgeted),
			activity: roundToCent(activity),
			balance: roundToCent(balance),
			...(isSnoozed ? { goal_snoozed_at: `${mStr.slice(0, 7)}-01T00:00:00Z` } : {})
		});
	}

	return map;
}

/**
 * Computes the unified target status for a category group by constructing a
 * virtual aggregate Category + MonthlyBudget map and delegating directly to
 * `computeUnifiedTargetStatus`, guaranteeing 100% parity with category targets.
 */
export function computeGroupUnifiedTargetStatus(
	groupId: string,
	groupName: string,
	groupCats: Category[],
	groupSettings: GroupCompanionSettings,
	monthStr: string,
	budgetLookupMap: Map<string, MonthlyBudget>,
	prebuiltGroupBudgetMap?: Map<string, MonthlyBudget>,
	allMonths?: string[]
): GroupTargetStatus | null {
	const goalType = groupSettings.groupTargetType;
	const rawAmount = groupSettings.groupTargetAmount;
	if (!goalType || rawAmount === null || !Number.isFinite(rawAmount) || rawAmount <= 0) {
		return null;
	}

	const normalizedMonth = normalizeMonthStart(monthStr) || monthStr;
	const virtualCategoryId = `__group_${groupId}__`;
	const createdOn = normalizeMonthStart(groupSettings.groupTargetCreatedOn ?? null);
	const targetMonth = normalizeDateToYMD(groupSettings.groupTargetMonth ?? null) || null;
	const snoozedMonths = groupSettings.groupTargetSnoozedMonths ?? [];

	let virtualCategory: Category;
	if (goalType === 'CAPPED_MF') {
		const capAmount = groupSettings.groupTargetCap;
		if (capAmount === null || capAmount === undefined || !Number.isFinite(capAmount) || capAmount <= 0) {
			return null;
		}
		const cadence: 'monthly' | 'weekly' = groupSettings.groupTargetCadence === 2 ? 'weekly' : 'monthly';
		const virtualNote = formatCategoryNote('', {
			events: [],
			customTarget: {
				type: 'CAPPED_MF',
				cadence,
				amount: roundToCent(rawAmount),
				cap: roundToCent(capAmount),
				...(createdOn ? { startMonth: createdOn.slice(0, 7) } : {}),
				...(groupSettings.groupTargetDay !== null && groupSettings.groupTargetDay !== undefined
					? { day: groupSettings.groupTargetDay }
					: {}),
				...(snoozedMonths.length > 0 ? { snoozedMonths } : {})
			}
		});
		virtualCategory = {
			category_id: virtualCategoryId,
			group_id: groupId,
			name: groupName,
			hidden: false,
			deleted: false,
			goal_type: null,
			goal_target: null,
			note: virtualNote
		};
	} else {
		virtualCategory = {
			category_id: virtualCategoryId,
			group_id: groupId,
			name: groupName,
			hidden: false,
			deleted: false,
			goal_type: goalType,
			goal_target: roundToCent(rawAmount),
			goal_creation_month: createdOn,
			goal_created_on: createdOn,
			goal_target_month: targetMonth,
			goal_needs_whole_amount: !!groupSettings.groupTargetNeedsWholeAmount,
			goal_cadence:
				groupSettings.groupTargetCadence !== undefined ? groupSettings.groupTargetCadence : null,
			goal_cadence_frequency:
				groupSettings.groupTargetCadenceFrequency !== undefined
					? groupSettings.groupTargetCadenceFrequency
					: null,
			goal_day: groupSettings.groupTargetDay !== undefined ? groupSettings.groupTargetDay : null
		};
	}

	let groupBudgetMap = prebuiltGroupBudgetMap;
	if (!groupBudgetMap) {
		const monthsToAggregate = new Set<string>();
		monthsToAggregate.add(normalizedMonth);
		monthsToAggregate.add(getPreviousMonthStr(normalizedMonth));
		if (allMonths && allMonths.length > 0) {
			for (const m of allMonths) {
				if (m <= normalizedMonth) monthsToAggregate.add(m);
			}
		} else {
			// Fallback window covers multi-month/yearly cycles in standalone calls
			const startBound = createdOn && createdOn < normalizedMonth ? createdOn : null;
			const targetBound =
				targetMonth && normalizeMonthStart(targetMonth)
					? normalizeMonthStart(targetMonth)!
					: null;
			const cadenceMonths = getCadenceMonths(
				groupSettings.groupTargetCadence ?? 1,
				groupSettings.groupTargetCadenceFrequency ?? 1
			);
			const cycleStart =
				targetBound && cadenceMonths > 0
					? getCycleStartMonth(targetBound, cadenceMonths)
					: null;
			let earliest = getPreviousMonthStr(normalizedMonth);
			if (startBound && startBound < earliest) earliest = startBound;
			if (cycleStart && cycleStart < earliest) earliest = cycleStart;
			const generated = generateContinuousMonths(earliest, normalizedMonth);
			for (const m of generated) {
				monthsToAggregate.add(m);
			}
		}
		groupBudgetMap = buildGroupAggregateBudgetMap(
			groupId,
			groupCats,
			monthsToAggregate,
			budgetLookupMap,
			snoozedMonths
		);
	}

	const unified = computeUnifiedTargetStatus(virtualCategory, normalizedMonth, groupBudgetMap);
	return {
		...unified,
		isGroupTarget: true
	};
}

export interface GroupRebalanceItem {
	categoryId: string;
	categoryName: string;
	currentBudgeted: number;
	currentBalance: number;
}

export interface GroupRebalanceUpdate {
	categoryId: string;
	categoryName: string;
	newBudgeted: number;
	delta: number;
	role: 'deficit' | 'donor';
}

export interface GroupRebalanceResult {
	totalDeficit: number;
	totalSurplus: number;
	coverableAmount: number;
	remainingDeficit: number;
	updates: GroupRebalanceUpdate[];
}

/**
 * Computes zero-sum `budgeted` updates that cover negative category balances
 * inside a group using the largest positive sibling balances first.
 * Never reduces any donor below $0.00 available and always preserves sum(budgeted).
 */
export function computeGroupRebalanceUpdates(items: GroupRebalanceItem[]): GroupRebalanceResult {
	const deficits = items
		.map((item) => ({
			...item,
			currentBudgeted: roundToCent(safeNum(item.currentBudgeted)),
			currentBalance: roundToCent(safeNum(item.currentBalance))
		}))
		.filter((item) => item.currentBalance < -0.005)
		.sort((a, b) => a.currentBalance - b.currentBalance || a.categoryId.localeCompare(b.categoryId));

	const surpluses = items
		.map((item) => ({
			...item,
			currentBudgeted: roundToCent(safeNum(item.currentBudgeted)),
			currentBalance: roundToCent(safeNum(item.currentBalance))
		}))
		.filter((item) => item.currentBalance > 0.005)
		.sort((a, b) => b.currentBalance - a.currentBalance || a.categoryId.localeCompare(b.categoryId));

	const totalDeficit = roundToCent(deficits.reduce((sum, d) => sum + -d.currentBalance, 0));
	const totalSurplus = roundToCent(surpluses.reduce((sum, s) => sum + s.currentBalance, 0));
	const coverableAmount = roundToCent(Math.min(totalDeficit, totalSurplus));
	const remainingDeficit = roundToCent(Math.max(0, totalDeficit - coverableAmount));

	if (coverableAmount <= 0.005) {
		return {
			totalDeficit,
			totalSurplus,
			coverableAmount: 0,
			remainingDeficit: totalDeficit,
			updates: []
		};
	}

	const updates: GroupRebalanceUpdate[] = [];
	let remainingToCover = coverableAmount;
	for (const d of deficits) {
		if (remainingToCover <= 0.005) break;
		const add = roundToCent(Math.min(-d.currentBalance, remainingToCover));
		if (add <= 0.005) continue;
		updates.push({
			categoryId: d.categoryId,
			categoryName: d.categoryName,
			newBudgeted: roundToCent(d.currentBudgeted + add),
			delta: add,
			role: 'deficit'
		});
		remainingToCover = roundToCent(remainingToCover - add);
	}

	let remainingToTake = coverableAmount;
	for (const s of surpluses) {
		if (remainingToTake <= 0.005) break;
		const take = roundToCent(Math.min(s.currentBalance, remainingToTake));
		if (take <= 0.005) continue;
		updates.push({
			categoryId: s.categoryId,
			categoryName: s.categoryName,
			newBudgeted: roundToCent(s.currentBudgeted - take),
			delta: -take,
			role: 'donor'
		});
		remainingToTake = roundToCent(remainingToTake - take);
	}

	return {
		totalDeficit,
		totalSurplus,
		coverableAmount,
		remainingDeficit,
		updates
	};
}

/**
 * Post-pass for group-budget distribution: shifts projected sibling surpluses
 * (largest first) to cover any projected negative category balances while
 * keeping the total group assignment unchanged.
 */
export function applyDeficitCoverToProjectedAssignments(
	groupCats: Array<{ categoryId: string; categoryName: string }>,
	oldAssignments: number[],
	oldBalances: number[],
	projectedAssignments: number[]
): number[] {
	if (groupCats.length === 0) return [...projectedAssignments];
	const items: GroupRebalanceItem[] = groupCats.map((cat, idx) => {
		const oldBudgeted = roundToCent(safeNum(oldAssignments[idx]));
		const oldBalance = roundToCent(safeNum(oldBalances[idx]));
		const projectedBudgeted = roundToCent(safeNum(projectedAssignments[idx]));
		return {
			categoryId: cat.categoryId,
			categoryName: cat.categoryName,
			currentBudgeted: projectedBudgeted,
			currentBalance: roundToCent(oldBalance - oldBudgeted + projectedBudgeted)
		};
	});

	const result = computeGroupRebalanceUpdates(items);
	if (result.updates.length === 0) {
		return [...projectedAssignments];
	}

	const adjustedById = new Map(result.updates.map((u) => [u.categoryId, u.newBudgeted]));
	return groupCats.map((cat, idx) =>
		adjustedById.has(cat.categoryId) ? adjustedById.get(cat.categoryId)! : projectedAssignments[idx]
	);
}
