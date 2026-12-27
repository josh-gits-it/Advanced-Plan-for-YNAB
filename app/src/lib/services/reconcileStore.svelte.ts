import { subscribeBridgeMessage, type BridgeMessageDetail } from './bridgeBus';
import { createLogger } from './logger';
import { settingsService } from './settingsService.svelte';

const log = createLogger('reconcileStore');
const NAMESPACE = 'YNAB_EXT_DELTA_SYNC';
const SAFE_ENTITY_ID_RE = /^[a-z0-9][a-z0-9_-]{0,127}$/i;

function isSafeEntityId(value: unknown): value is string {
	return typeof value === 'string' && SAFE_ENTITY_ID_RE.test(value.trim());
}

export interface AccountReconcileItem {
	accountId: string;
	name: string;
	onBudget: boolean;
	closed: boolean;
	accountType: string;
	isLoan: boolean;
	sortableIndex: number;
	clearedUnreconciledCount: number;
	unclearedCount: number;
	unapprovedCount: number;
	clearedBalance: number | null;
	isLinked: boolean;
	isDirectImportError: boolean;
	directImportBalance: number | null;
	directImportBalanceUpdatedRecently: boolean;
	bankBalanceMatchesCleared: boolean;
	lastReconciledAt: string | null;
}

export interface AnchorRect {
	top: number;
	left: number;
	right: number;
	bottom: number;
	width: number;
	height: number;
}

export type WalkthroughStatus =
	| 'idle'
	| 'navigating'
	| 'awaiting_reconcile'
	| 'paused'
	| 'completed';

interface StepBaseline {
	accountId: string;
	clearedCount: number;
	lastReconciledAt: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function parseAccountItem(raw: unknown): AccountReconcileItem | null {
	if (!isRecord(raw) || !isSafeEntityId(raw.accountId)) {
		return null;
	}
	return {
		accountId: raw.accountId.trim(),
		name: typeof raw.name === 'string' ? raw.name : 'Unnamed Account',
		onBudget: raw.onBudget !== false,
		closed: Boolean(raw.closed),
		accountType: typeof raw.accountType === 'string' ? raw.accountType : '',
		isLoan: Boolean(raw.isLoan),
		sortableIndex: typeof raw.sortableIndex === 'number' ? raw.sortableIndex : 0,
		clearedUnreconciledCount:
			typeof raw.clearedUnreconciledCount === 'number' ? raw.clearedUnreconciledCount : 0,
		unclearedCount: typeof raw.unclearedCount === 'number' ? raw.unclearedCount : 0,
		unapprovedCount: typeof raw.unapprovedCount === 'number' ? raw.unapprovedCount : 0,
		clearedBalance: typeof raw.clearedBalance === 'number' ? raw.clearedBalance : null,
		isLinked: Boolean(raw.isLinked),
		isDirectImportError: Boolean(raw.isDirectImportError),
		directImportBalance:
			typeof raw.directImportBalance === 'number' ? raw.directImportBalance : null,
		directImportBalanceUpdatedRecently: Boolean(raw.directImportBalanceUpdatedRecently),
		bankBalanceMatchesCleared: Boolean(raw.bankBalanceMatchesCleared),
		lastReconciledAt: typeof raw.lastReconciledAt === 'string' ? raw.lastReconciledAt : null
	};
}

export function formatRelativeReconciled(iso: string | null): string {
	if (!iso) return 'never reconciled';
	const ts = Date.parse(iso);
	if (Number.isNaN(ts)) return 'reconciled previously';
	const diffMs = Math.max(0, Date.now() - ts);
	const diffHours = Math.floor(diffMs / 3_600_000);
	if (diffHours < 24) {
		return diffHours <= 1 ? 'reconciled today' : `reconciled ${diffHours}h ago`;
	}
	const diffDays = Math.floor(diffHours / 24);
	if (diffDays < 14) {
		return `reconciled ${diffDays}d ago`;
	}
	const diffWeeks = Math.floor(diffDays / 7);
	if (diffWeeks < 8) {
		return `reconciled ${diffWeeks}w ago`;
	}
	const diffMonths = Math.floor(diffDays / 30);
	return `reconciled ${diffMonths}mo ago`;
}

export function formatAccountTooltip(acc: AccountReconcileItem): string {
	const countLabel =
		acc.clearedUnreconciledCount === 1
			? '1 cleared, unreconciled transaction'
			: `${acc.clearedUnreconciledCount} cleared, unreconciled transactions`;
	const bankStatus = acc.bankBalanceMatchesCleared
		? 'Bank balance matches'
		: acc.isLinked
			? acc.isDirectImportError
				? 'Bank link needs attention'
				: 'Bank balance differs or pending update'
			: 'Unlinked account';
	const recText = formatRelativeReconciled(acc.lastReconciledAt);
	const capitalizedRec = recText.charAt(0).toUpperCase() + recText.slice(1);
	return `${countLabel} · ${bankStatus} · ${capitalizedRec}`;
}

export function isAccountEligibleForReconcile(
	acc: AccountReconcileItem,
	includeTracking: boolean
): boolean {
	if (acc.closed || acc.isLoan) return false;
	if (!acc.onBudget && !includeTracking) return false;
	return acc.clearedUnreconciledCount > 0;
}

class ReconcileStore {
	budgetId = $state<string>('');
	accountList = $state<AccountReconcileItem[]>([]);
	accountsById = $state<Record<string, AccountReconcileItem>>({});

	checklistOpen = $state<boolean>(false);
	checklistAnchorRect = $state<AnchorRect | null>(null);

	walkthroughStatus = $state<WalkthroughStatus>('idle');
	queue = $state<string[]>([]);
	currentIndex = $state<number>(0);
	reconciledIds = $state<string[]>([]);
	pauseReason = $state<string>('');
	completionSummary = $state<{ reconciled: number; total: number } | null>(null);

	eligibleAccounts = $derived.by(() =>
		this.accountList.filter((acc) =>
			isAccountEligibleForReconcile(acc, settingsService.reconcileIncludeTracking)
		)
	);
	eligibleCashAccounts = $derived.by(() => this.eligibleAccounts.filter((acc) => acc.onBudget));
	eligibleTrackingAccounts = $derived.by(() =>
		this.eligibleAccounts.filter((acc) => !acc.onBudget)
	);
	eligibleCount = $derived<number>(this.eligibleAccounts.length);

	excludedDefaultIdSet = $derived.by(() => {
		if (!this.budgetId) return new Set<string>();
		return new Set(settingsService.getExcludedReconcileAccountIds(this.budgetId));
	});

	defaultSelectedAccountIds = $derived.by(() =>
		this.eligibleAccounts
			.filter((acc) => !this.excludedDefaultIdSet.has(acc.accountId))
			.map((acc) => acc.accountId)
	);

	hasExcludedDefaultsInEligible = $derived.by(() =>
		this.eligibleAccounts.some((acc) => this.excludedDefaultIdSet.has(acc.accountId))
	);

	configurableAccounts = $derived.by(() =>
		this.accountList.filter(
			(acc) =>
				!acc.closed && !acc.isLoan && (acc.onBudget || settingsService.reconcileIncludeTracking)
		)
	);

	isAccountExcludedByDefault(accountId: string): boolean {
		return this.excludedDefaultIdSet.has(accountId);
	}

	async setAccountExcludedByDefault(accountId: string, excluded: boolean): Promise<void> {
		if (!this.budgetId) {
			log.warn('reconcile_store.excluded_save_skipped_no_budget', { accountId, excluded });
			return;
		}
		if (this.isAccountExcludedByDefault(accountId) === excluded) return;
		await settingsService.setAccountExcludedFromReconcileDefault(
			this.budgetId,
			accountId,
			excluded
		);
	}

	currentAccountId = $derived<string | null>(
		this.currentIndex >= 0 && this.currentIndex < this.queue.length
			? this.queue[this.currentIndex]
			: null
	);
	currentAccount = $derived<AccountReconcileItem | null>(
		this.currentAccountId ? (this.accountsById[this.currentAccountId] ?? null) : null
	);

	private isInitialized = false;
	private unsubscribeBridge: (() => void) | null = null;
	private onDeactivateAdvancedPlan: (() => void) | null = null;
	private pendingOpenChecklist = false;
	private lastSummaryRequestAt = 0;
	private emptySummaryRetryCount = 0;
	private emptySummaryRetryRoute = '';
	private stepGeneration = 0;
	private baseline: StepBaseline | null = null;
	private navTimer: ReturnType<typeof setInterval> | null = null;
	private modalTimer: ReturnType<typeof setInterval> | null = null;
	private graceTimer: ReturnType<typeof setTimeout> | null = null;
	private advanceTimer: ReturnType<typeof setTimeout> | null = null;
	private completionDismissTimer: ReturnType<typeof setTimeout> | null = null;
	private clickRafId: number | null = null;

	initialize(options?: { onDeactivateAdvancedPlan?: () => void }) {
		if (options?.onDeactivateAdvancedPlan) {
			this.onDeactivateAdvancedPlan = options.onDeactivateAdvancedPlan;
		}
		if (this.isInitialized) return;
		this.isInitialized = true;

		this.unsubscribeBridge = subscribeBridgeMessage((detail) => {
			this.handleBridgeMessage(detail);
		});
		this.requestSummary();
	}

	destroy() {
		this.unsubscribeBridge?.();
		this.unsubscribeBridge = null;
		this.clearStepWatchers();
		this.isInitialized = false;
	}

	requestSummary() {
		if (typeof window === 'undefined' || !window.location?.origin) return;
		this.lastSummaryRequestAt = Date.now();
		window.postMessage(
			{ namespace: NAMESPACE, type: 'GET_RECONCILE_SUMMARY' },
			window.location.origin
		);
	}

	shouldRetryEmptySummary(routeKey = ''): boolean {
		if (this.accountList.length > 0) return false;
		if (routeKey !== this.emptySummaryRetryRoute) return true;
		return this.emptySummaryRetryCount < 10 && Date.now() - this.lastSummaryRequestAt >= 1500;
	}

	/**
	 * Retries summary hydration after fresh login or budget switch when page_script
	 * responded before Ember's budgetViewModel finished loading.
	 */
	requestSummaryIfEmpty(routeKey = '') {
		if (this.accountList.length > 0) return;
		if (routeKey !== this.emptySummaryRetryRoute) {
			this.emptySummaryRetryRoute = routeKey;
			this.emptySummaryRetryCount = 0;
		}
		if (this.emptySummaryRetryCount >= 10) return;
		if (Date.now() - this.lastSummaryRequestAt < 1500) return;
		this.emptySummaryRetryCount++;
		this.requestSummary();
	}

	private handleBridgeMessage(detail: BridgeMessageDetail) {
		const type = detail?.type;
		if (type === 'PAGE_SCRIPT_READY') {
			this.requestSummary();
			return;
		}
		if (type === 'BUDGET_SWITCH_STARTING') {
			this.stopWalkthrough();
			this.closeChecklist();
			this.budgetId = '';
			this.accountList = [];
			this.accountsById = {};
			this.pendingOpenChecklist = false;
			this.emptySummaryRetryCount = 0;
			this.lastSummaryRequestAt = 0;
			return;
		}
		if (type === 'ACCOUNT_RECONCILE_SUMMARY') {
			const payload = detail.payload;
			if (!isRecord(payload)) return;
			const incomingBudgetId = isSafeEntityId(payload.budgetId) ? payload.budgetId.trim() : '';
			const rawAccounts = Array.isArray(payload.accounts) ? payload.accounts : [];
			const nextList: AccountReconcileItem[] = [];
			const nextMap: Record<string, AccountReconcileItem> = {};
			for (const raw of rawAccounts) {
				const parsed = parseAccountItem(raw);
				if (parsed) {
					nextList.push(parsed);
					nextMap[parsed.accountId] = parsed;
				}
			}
			this.budgetId = incomingBudgetId;
			this.accountList = nextList;
			this.accountsById = nextMap;
			if (nextList.length > 0) {
				this.emptySummaryRetryCount = 0;
			}

			if (this.walkthroughStatus === 'awaiting_reconcile' || this.walkthroughStatus === 'paused') {
				this.checkCurrentStepCompletion(this.stepGeneration);
			}
		}
	}

	private toAnchorRect(rect: DOMRect | AnchorRect): AnchorRect {
		return {
			top: rect.top,
			left: rect.left,
			right: rect.right,
			bottom: rect.bottom,
			width: rect.width,
			height: rect.height
		};
	}

	openChecklist(rect?: DOMRect | AnchorRect | null) {
		if (rect) {
			this.checklistAnchorRect = this.toAnchorRect(rect);
		}
		this.checklistOpen = true;
	}

	closeChecklist() {
		this.checklistOpen = false;
	}

	toggleChecklist(rect?: DOMRect | AnchorRect | null) {
		if (this.checklistOpen) {
			this.closeChecklist();
		} else {
			this.openChecklist(rect);
		}
	}

	consumePendingOpenChecklist(): boolean {
		if (!this.pendingOpenChecklist) return false;
		this.pendingOpenChecklist = false;
		return true;
	}

	openAllAccountsAndChecklist() {
		this.onDeactivateAdvancedPlan?.();
		const isAllAccounts =
			/^\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/accounts\/?$/i.test(
				window.location.pathname
			);
		if (isAllAccounts) {
			const btn = document.querySelector<HTMLElement>('[data-ap-bulk-reconcile-btn="true"]');
			if (btn) {
				this.openChecklist(btn.getBoundingClientRect());
				return;
			}
		}
		this.pendingOpenChecklist = true;
		window.postMessage(
			{ namespace: NAMESPACE, type: 'NAVIGATE_TO_ALL_ACCOUNTS' },
			window.location.origin
		);
	}

	navigateToAllAccountsPage() {
		this.onDeactivateAdvancedPlan?.();
		window.postMessage(
			{ namespace: NAMESPACE, type: 'NAVIGATE_TO_ALL_ACCOUNTS' },
			window.location.origin
		);
	}

	startWalkthrough(accountIds: string[]) {
		const validQueue: string[] = [];
		const seen = new Set<string>();
		for (const id of accountIds) {
			if (typeof id === 'string' && id && !seen.has(id) && this.accountsById[id]) {
				seen.add(id);
				validQueue.push(id);
			}
		}
		if (validQueue.length === 0) return;

		this.closeChecklist();
		if (typeof document !== 'undefined') {
			document.querySelectorAll('[data-ap-bulk-reconcile-btn="true"]').forEach((el) => el.remove());
		}
		this.queue = validQueue;
		this.currentIndex = 0;
		this.reconciledIds = [];
		this.pauseReason = '';
		this.completionSummary = null;
		log.debug('reconcile.walkthrough_started', { count: validQueue.length });
		this.enterStep(0);
	}

	stopWalkthrough() {
		this.stepGeneration++;
		this.clearStepWatchers();
		this.walkthroughStatus = 'idle';
		this.queue = [];
		this.currentIndex = 0;
		this.reconciledIds = [];
		this.pauseReason = '';
		this.completionSummary = null;
		this.baseline = null;
	}

	dismissCompletion() {
		this.stopWalkthrough();
	}

	skipCurrent() {
		this.dismissNativeReconcileModal();
		this.enterStep(this.currentIndex + 1);
	}

	goPrevious() {
		if (this.currentIndex <= 0) return;
		this.dismissNativeReconcileModal();
		this.enterStep(this.currentIndex - 1);
	}

	reopenNativeReconcile() {
		if (!this.currentAccountId) return;
		const reconcileBtn = document.querySelector<HTMLButtonElement>(
			'button.accounts-header-reconcile'
		);
		const isAtTarget = window.location.pathname.includes(`/accounts/${this.currentAccountId}`);
		if (isAtTarget && reconcileBtn && reconcileBtn.offsetParent !== null) {
			if (!document.querySelector('.modal-overlay.active.modal-account-reconcile')) {
				reconcileBtn.click();
			}
			this.walkthroughStatus = 'awaiting_reconcile';
			this.pauseReason = '';
			this.startReconcileModalWatcher(this.stepGeneration);
			return;
		}
		this.enterStep(this.currentIndex);
	}

	private dismissNativeReconcileModal(): void {
		if (typeof document === 'undefined') return;
		const activeModal = document.querySelector<HTMLElement>(
			'.modal-overlay.active.modal-account-reconcile'
		);
		if (!activeModal) return;

		document.dispatchEvent(
			new KeyboardEvent('keydown', {
				key: 'Escape',
				code: 'Escape',
				keyCode: 27,
				bubbles: true,
				cancelable: true
			})
		);

		const stillOpen = document.querySelector<HTMLElement>(
			'.modal-overlay.active.modal-account-reconcile'
		);
		if (stillOpen) {
			stillOpen.click();
		}
	}

	private clearStepWatchers() {
		if (this.navTimer) {
			clearInterval(this.navTimer);
			this.navTimer = null;
		}
		if (this.modalTimer) {
			clearInterval(this.modalTimer);
			this.modalTimer = null;
		}
		if (this.graceTimer) {
			clearTimeout(this.graceTimer);
			this.graceTimer = null;
		}
		if (this.advanceTimer) {
			clearTimeout(this.advanceTimer);
			this.advanceTimer = null;
		}
		if (this.completionDismissTimer) {
			clearTimeout(this.completionDismissTimer);
			this.completionDismissTimer = null;
		}
		if (this.clickRafId !== null && typeof window !== 'undefined') {
			window.cancelAnimationFrame(this.clickRafId);
			this.clickRafId = null;
		}
	}

	private enterStep(index: number) {
		this.clearStepWatchers();
		const gen = ++this.stepGeneration;

		if (index >= this.queue.length) {
			this.dismissNativeReconcileModal();
			this.walkthroughStatus = 'completed';
			this.completionSummary = {
				reconciled: this.reconciledIds.length,
				total: this.queue.length
			};
			this.baseline = null;
			log.debug('reconcile.walkthrough_completed', this.completionSummary);
			if (typeof window !== 'undefined' && window.location?.origin) {
				window.postMessage(
					{ namespace: NAMESPACE, type: 'NAVIGATE_TO_ALL_ACCOUNTS' },
					window.location.origin
				);
			}
			this.completionDismissTimer = setTimeout(() => {
				this.completionDismissTimer = null;
				if (this.walkthroughStatus === 'completed') {
					this.dismissCompletion();
				}
			}, 4500);
			return;
		}

		const accountId = this.queue[index];
		const acc = this.accountsById[accountId];
		const alreadyReconciledInSession = this.reconciledIds.includes(accountId);
		this.currentIndex = index;
		this.walkthroughStatus = 'navigating';
		this.pauseReason = '';
		this.baseline = {
			accountId,
			clearedCount: acc?.clearedUnreconciledCount ?? 0,
			lastReconciledAt: acc?.lastReconciledAt ?? null
		};

		this.onDeactivateAdvancedPlan?.();
		window.postMessage(
			{ namespace: NAMESPACE, type: 'NAVIGATE_TO_ACCOUNT', payload: { accountId } },
			window.location.origin
		);

		const startedAt = Date.now();
		let routeArrivedAt: number | null = null;

		this.navTimer = setInterval(() => {
			if (gen !== this.stepGeneration || this.walkthroughStatus !== 'navigating') {
				if (this.navTimer) clearInterval(this.navTimer);
				this.navTimer = null;
				return;
			}

			const isAtRoute = window.location.pathname.includes(`/accounts/${accountId}`);
			if (isAtRoute && routeArrivedAt === null) {
				routeArrivedAt = Date.now();
			}

			const reconcileBtn = document.querySelector<HTMLButtonElement>(
				'button.accounts-header-reconcile'
			);
			if (isAtRoute && reconcileBtn && reconcileBtn.offsetParent !== null) {
				document
					.querySelectorAll('[data-ap-bulk-reconcile-btn="true"]')
					.forEach((el) => el.remove());

				if (document.querySelector('.modal-overlay.active.modal-account-reconcile')) {
					this.dismissNativeReconcileModal();
					return;
				}

				if (this.navTimer) clearInterval(this.navTimer);
				this.navTimer = null;

				if (alreadyReconciledInSession) {
					this.walkthroughStatus = 'paused';
					this.pauseReason =
						'Already reconciled in this session — review or click Reconcile / Skip';
					this.startReconcileModalWatcher(gen);
					return;
				}

				const clickWhenSettled = () => {
					if (gen !== this.stepGeneration || this.walkthroughStatus !== 'navigating') return;
					const freshBtn =
						document.querySelector<HTMLButtonElement>('button.accounts-header-reconcile') ||
						reconcileBtn;
					if (
						freshBtn &&
						freshBtn.offsetParent !== null &&
						!document.querySelector('.modal-overlay.active.modal-account-reconcile')
					) {
						freshBtn.click();
					}
					this.walkthroughStatus = 'awaiting_reconcile';
					this.startReconcileModalWatcher(gen);
				};

				if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
					this.clickRafId = window.requestAnimationFrame(() => {
						if (gen !== this.stepGeneration || this.walkthroughStatus !== 'navigating') return;
						this.clickRafId = window.requestAnimationFrame(() => {
							this.clickRafId = null;
							clickWhenSettled();
						});
					});
				} else {
					clickWhenSettled();
				}
				return;
			}

			const elapsed = Date.now() - startedAt;
			const sinceRoute = routeArrivedAt !== null ? Date.now() - routeArrivedAt : 0;
			if (elapsed >= 4000 || (routeArrivedAt !== null && sinceRoute >= 1500)) {
				if (this.navTimer) clearInterval(this.navTimer);
				this.navTimer = null;
				this.walkthroughStatus = 'paused';
				this.pauseReason = 'Reconcile button was not found on this account view.';
				this.startReconcileModalWatcher(gen);
			}
		}, 60);
	}

	private startReconcileModalWatcher(gen: number) {
		if (this.modalTimer) {
			clearInterval(this.modalTimer);
			this.modalTimer = null;
		}
		if (this.graceTimer) {
			clearTimeout(this.graceTimer);
			this.graceTimer = null;
		}

		let sawModalOpen = Boolean(
			document.querySelector('.modal-overlay.active.modal-account-reconcile')
		);

		this.modalTimer = setInterval(() => {
			if (
				gen !== this.stepGeneration ||
				(this.walkthroughStatus !== 'awaiting_reconcile' && this.walkthroughStatus !== 'paused')
			) {
				if (this.modalTimer) clearInterval(this.modalTimer);
				this.modalTimer = null;
				return;
			}

			if (this.checkCurrentStepCompletion(gen)) {
				return;
			}

			const modalOpen = Boolean(
				document.querySelector('.modal-overlay.active.modal-account-reconcile')
			);
			if (modalOpen) {
				sawModalOpen = true;
				if (this.graceTimer) {
					clearTimeout(this.graceTimer);
					this.graceTimer = null;
				}
				if (this.walkthroughStatus === 'paused') {
					this.walkthroughStatus = 'awaiting_reconcile';
					this.pauseReason = '';
				}
			} else if (
				sawModalOpen &&
				this.walkthroughStatus === 'awaiting_reconcile' &&
				!this.graceTimer
			) {
				this.graceTimer = setTimeout(() => {
					this.graceTimer = null;
					if (gen !== this.stepGeneration || this.walkthroughStatus !== 'awaiting_reconcile') {
						return;
					}
					if (this.checkCurrentStepCompletion(gen)) {
						return;
					}
					if (!document.querySelector('.modal-overlay.active.modal-account-reconcile')) {
						this.walkthroughStatus = 'paused';
						this.pauseReason = 'Paused — finish editing or click Reconcile / Skip';
					}
				}, 450);
			}
		}, 80);
	}

	private isCelebrationModalVisible(): boolean {
		if (typeof document === 'undefined') return false;
		const modal = document.querySelector<HTMLElement>(
			'.modal-overlay.active.modal-account-reconcile'
		);
		if (!modal) return false;
		if (modal.querySelector('button, input')) return false;
		return (modal.textContent || '').toLowerCase().includes('account reconciled');
	}

	private checkCurrentStepCompletion(gen: number): boolean {
		if (gen !== this.stepGeneration || !this.baseline) return false;
		if (this.walkthroughStatus !== 'awaiting_reconcile' && this.walkthroughStatus !== 'paused') {
			return false;
		}

		const acc = this.accountsById[this.baseline.accountId];
		if (!acc) return false;

		const isReconciledNow =
			(this.baseline.clearedCount > 0 && acc.clearedUnreconciledCount === 0) ||
			(acc.lastReconciledAt !== null && acc.lastReconciledAt !== this.baseline.lastReconciledAt) ||
			this.isCelebrationModalVisible();

		if (!isReconciledNow) return false;

		this.clearStepWatchers();
		if (!this.reconciledIds.includes(this.baseline.accountId)) {
			this.reconciledIds = [...this.reconciledIds, this.baseline.accountId];
		}

		this.dismissNativeReconcileModal();

		const waitStart = Date.now();
		const tryAdvance = () => {
			if (gen !== this.stepGeneration) return;
			const modalStillOpen = Boolean(
				document.querySelector('.modal-overlay.active.modal-account-reconcile')
			);
			if (modalStillOpen && Date.now() - waitStart < 240) {
				this.dismissNativeReconcileModal();
				this.advanceTimer = setTimeout(tryAdvance, 50);
				return;
			}
			this.enterStep(this.currentIndex + 1);
		};
		this.advanceTimer = setTimeout(tryAdvance, 60);
		return true;
	}
}

export const reconcileStore = new ReconcileStore();
