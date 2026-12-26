import { describe, expect, it, vi } from 'vitest';
import {
	collectCandidateTransactionsForReconcile,
	computeAccountReconcileSummaryFromEntities,
	isLoanAccountType
} from '../../extension/bridge/reconcileSummary';
import { parseAccountItem } from './reconcileStore.svelte';

describe('isLoanAccountType', () => {
	it('identifies mortgage, loan, and debt account types while excluding credit cards and lines of credit', () => {
		expect(isLoanAccountType('Mortgage')).toBe(true);
		expect(isLoanAccountType('autoLoan')).toBe(true);
		expect(isLoanAccountType('student_loan')).toBe(true);
		expect(isLoanAccountType('personalLoan')).toBe(true);
		expect(isLoanAccountType('medicalDebt')).toBe(true);
		expect(isLoanAccountType('otherDebt')).toBe(true);

		expect(isLoanAccountType('Checking')).toBe(false);
		expect(isLoanAccountType('Savings')).toBe(false);
		expect(isLoanAccountType('CreditCard')).toBe(false);
		expect(isLoanAccountType('credit_card')).toBe(false);
		expect(isLoanAccountType('lineOfCredit')).toBe(false);
		expect(isLoanAccountType('OtherAsset')).toBe(false);
	});
});

describe('computeAccountReconcileSummaryFromEntities', () => {
	it('counts cleared-unreconciled, uncleared, and unapproved transactions while ignoring reconciled, pending, and tombstoned rows', () => {
		const accounts = [
			{
				id: 'acc-1',
				accountName: 'Checking',
				onBudget: true,
				isClosed: false,
				accountType: 'Checking',
				sortableIndex: 1
			}
		];
		const accountCalculations = [
			{
				id: 'ac/acc-1',
				entitiesAccountId: 'acc-1',
				clearedBalance: 125000
			}
		];
		const transactions = [
			// Cleared, unreconciled, approved (plain string) -> counts
			{ id: 't1', accountId: 'acc-1', cleared: 'Cleared', accepted: true, source: 'Imported' },
			// Cleared via Ember method getter, unreconciled, approved -> counts
			{
				id: 't2',
				accountId: 'acc-1',
				isCleared: () => true,
				isReconciled: () => false,
				isUncleared: () => false,
				accepted: true
			},
			// Cleared, unreconciled, unapproved -> counts in unapprovedCount ONLY, NOT clearedUnreconciledCount
			{ id: 't3', accountId: 'acc-1', cleared: 'Cleared', accepted: false },
			// Reconciled via Ember method getter -> ignored from clearedUnreconciledCount
			{
				id: 't4',
				accountId: 'acc-1',
				cleared: 'Reconciled',
				isReconciled: () => true,
				accepted: true
			},
			// Uncleared via Ember method getter -> counts in unclearedCount
			{
				id: 't5',
				accountId: 'acc-1',
				isCleared: () => false,
				isReconciled: () => false,
				isUncleared: () => true,
				accepted: true
			},
			// Internal shadow/pending import sources -> ignored completely
			{ id: 't6', accountId: 'acc-1', cleared: 'Cleared', accepted: false, source: 'Pending' },
			{
				id: 't7',
				accountId: 'acc-1',
				cleared: 'Cleared',
				accepted: true,
				source: 'matched_import'
			},
			{
				id: 't8',
				accountId: 'acc-1',
				cleared: 'Uncleared',
				accepted: false,
				source: 'matched_pending'
			},
			{
				id: 't9',
				accountId: 'acc-1',
				cleared: 'Cleared',
				accepted: false,
				source: 'raw_import'
			},
			// Tombstoned -> ignored completely
			{ id: 't10', accountId: 'acc-1', cleared: 'Cleared', accepted: true, isTombstone: true }
		];

		const [item] = computeAccountReconcileSummaryFromEntities({
			accounts,
			accountCalculations,
			transactions
		});

		expect(item.accountId).toBe('acc-1');
		expect(item.clearedUnreconciledCount).toBe(2);
		expect(item.unclearedCount).toBe(1);
		expect(item.unapprovedCount).toBe(1);
		expect(item.clearedBalance).toBe(125000);
	});

	it('evaluates linked bank balance matching against fresh, healthy direct-import accounts', () => {
		const accounts = [
			{
				id: 'acc-matched',
				accountName: 'Matched Bank',
				onBudget: true,
				isClosed: false,
				accountType: 'Checking',
				sortableIndex: 1,
				isDirectImportActive: true,
				isDirectImportError: false,
				directImportBalance: 500000,
				directImportBalanceUpdatedRecently: true
			},
			{
				id: 'acc-stale',
				accountName: 'Stale Bank',
				onBudget: true,
				isClosed: false,
				accountType: 'Checking',
				sortableIndex: 2,
				isDirectImportActive: true,
				isDirectImportError: false,
				directImportBalance: 500000,
				directImportBalanceUpdatedRecently: false
			},
			{
				id: 'acc-error',
				accountName: 'Errored Bank',
				onBudget: true,
				isClosed: false,
				accountType: 'Checking',
				sortableIndex: 3,
				isDirectImportActive: true,
				isDirectImportError: true,
				directImportBalance: 500000,
				directImportBalanceUpdatedRecently: true
			},
			{
				id: 'acc-mismatch',
				accountName: 'Mismatched Bank',
				onBudget: true,
				isClosed: false,
				accountType: 'CreditCard',
				sortableIndex: 4,
				isDirectImportActive: true,
				isDirectImportError: false,
				directImportBalance: -25000,
				directImportBalanceUpdatedRecently: true
			},
			{
				id: 'acc-unlinked',
				accountName: 'Cash Wallet',
				onBudget: true,
				isClosed: false,
				accountType: 'Cash',
				sortableIndex: 5,
				isDirectImportActive: false
			}
		];
		const accountCalculations = [
			{ entitiesAccountId: 'acc-matched', clearedBalance: 500000 },
			{ entitiesAccountId: 'acc-stale', clearedBalance: 500000 },
			{ entitiesAccountId: 'acc-error', clearedBalance: 500000 },
			{ entitiesAccountId: 'acc-mismatch', clearedBalance: -30000 },
			{ entitiesAccountId: 'acc-unlinked', clearedBalance: 10000 }
		];

		const summary = computeAccountReconcileSummaryFromEntities({
			accounts,
			accountCalculations,
			transactions: []
		});

		const byId = Object.fromEntries(summary.map((a) => [a.accountId, a]));
		expect(byId['acc-matched'].bankBalanceMatchesCleared).toBe(true);
		expect(byId['acc-stale'].bankBalanceMatchesCleared).toBe(false);
		expect(byId['acc-error'].bankBalanceMatchesCleared).toBe(false);
		expect(byId['acc-mismatch'].bankBalanceMatchesCleared).toBe(false);
		expect(byId['acc-unlinked'].bankBalanceMatchesCleared).toBe(false);
	});

	it('marks loan/mortgage accounts, preserves credit card & tracking, ignores tombstones, and sorts Cash before Tracking', () => {
		const accounts = [
			{
				id: 'acc-track-2',
				accountName: 'Roth IRA',
				onBudget: false,
				isClosed: false,
				accountType: 'OtherAsset',
				sortableIndex: 20
			},
			{
				id: 'acc-loan',
				accountName: 'Mortgage',
				onBudget: false,
				isClosed: false,
				accountType: 'Mortgage',
				sortableIndex: 1
			},
			{
				id: 'acc-cc',
				accountName: 'Visa',
				onBudget: true,
				isClosed: false,
				accountType: 'CreditCard',
				sortableIndex: 10
			},
			{
				id: 'acc-checking',
				accountName: 'Primary Checking',
				onBudget: true,
				isClosed: false,
				accountType: 'Checking',
				sortableIndex: 2,
				lastReconciledAt: new Date('2026-11-20T12:00:00.000Z')
			},
			{
				id: 'acc-tomb',
				accountName: 'Deleted',
				onBudget: true,
				isClosed: false,
				accountType: 'Checking',
				sortableIndex: 0,
				isTombstone: true
			}
		];

		const summary = computeAccountReconcileSummaryFromEntities({
			accounts,
			accountCalculations: [],
			transactions: []
		});

		expect(summary.map((a) => a.accountId)).toEqual([
			'acc-checking',
			'acc-cc',
			'acc-loan',
			'acc-track-2'
		]);
		expect(summary.find((a) => a.accountId === 'acc-loan')?.isLoan).toBe(true);
		expect(summary.find((a) => a.accountId === 'acc-cc')?.isLoan).toBe(false);
		expect(summary.find((a) => a.accountId === 'acc-track-2')?.isLoan).toBe(false);
		expect(summary.find((a) => a.accountId === 'acc-checking')?.lastReconciledAt).toBe(
			'2026-11-20T12:00:00.000Z'
		);
	});
});

describe('reconcileStore walkthrough Prev navigation and zero-count baseline guard', () => {
	it('does not auto-advance when stepping backwards onto an already-reconciled account and removes unused skippedIds', async () => {
		const { reconcileStore } = await import('./reconcileStore.svelte');

		expect('skippedIds' in (reconcileStore as unknown as Record<string, unknown>)).toBe(false);

		reconcileStore.accountsById = {
			'acc-1': {
				accountId: 'acc-1',
				name: 'Checking',
				onBudget: true,
				closed: false,
				accountType: 'Checking',
				isLoan: false,
				sortableIndex: 1,
				clearedUnreconciledCount: 0,
				unclearedCount: 0,
				unapprovedCount: 0,
				clearedBalance: 1000,
				isLinked: true,
				isDirectImportError: false,
				directImportBalance: 1000,
				directImportBalanceUpdatedRecently: true,
				bankBalanceMatchesCleared: true,
				lastReconciledAt: '2026-12-06T12:00:00.000Z'
			},
			'acc-2': {
				accountId: 'acc-2',
				name: 'Savings',
				onBudget: true,
				closed: false,
				accountType: 'Savings',
				isLoan: false,
				sortableIndex: 2,
				clearedUnreconciledCount: 3,
				unclearedCount: 0,
				unapprovedCount: 0,
				clearedBalance: 5000,
				isLinked: true,
				isDirectImportError: false,
				directImportBalance: 5000,
				directImportBalanceUpdatedRecently: true,
				bankBalanceMatchesCleared: true,
				lastReconciledAt: '2026-11-01T12:00:00.000Z'
			}
		};

		// Simulate session at step 1 ('acc-2') where 'acc-1' was already reconciled
		const storeInternal = reconcileStore as unknown as {
			queue: string[];
			currentIndex: number;
			reconciledIds: string[];
			walkthroughStatus: string;
			stepGeneration: number;
			baseline: { accountId: string; clearedCount: number; lastReconciledAt: string | null } | null;
			checkCurrentStepCompletion: (gen: number) => boolean;
		};
		storeInternal.queue = ['acc-1', 'acc-2'];
		storeInternal.currentIndex = 0;
		storeInternal.reconciledIds = ['acc-1'];
		storeInternal.walkthroughStatus = 'paused';
		storeInternal.stepGeneration = 7;
		storeInternal.baseline = {
			accountId: 'acc-1',
			clearedCount: 0,
			lastReconciledAt: '2026-12-06T12:00:00.000Z'
		};

		// With baseline.clearedCount === 0 and unchanged lastReconciledAt, checkCurrentStepCompletion must return false
		expect(storeInternal.checkCurrentStepCompletion(7)).toBe(false);
		expect(reconcileStore.currentIndex).toBe(0);

		// When baseline.clearedCount > 0 and clearedUnreconciledCount drops to 0, completion triggers
		storeInternal.baseline = {
			accountId: 'acc-1',
			clearedCount: 2,
			lastReconciledAt: '2026-12-06T12:00:00.000Z'
		};
		expect(storeInternal.checkCurrentStepCompletion(7)).toBe(true);

		reconcileStore.stopWalkthrough();
	});
});

describe('collectCandidateTransactionsForReconcile', () => {
	it('streams candidate unreconciled/unapproved rows across liveDict + socDict without scanning fallback getters or stale reconciled rows', () => {
		const liveDict: Record<string, unknown> = {
			// Live reconciled overrides stale SOC cleared row -> excluded
			'tx-newly-reconciled': {
				id: 'tx-newly-reconciled',
				accountId: 'acc-1',
				cleared: 'Reconciled',
				accepted: true
			},
			// Live tombstoned overrides stale SOC cleared row -> excluded
			'tx-deleted': {
				id: 'tx-deleted',
				accountId: 'acc-1',
				isTombstone: true,
				cleared: 'Cleared'
			},
			// Live cleared unreconciled -> included
			'tx-live-cleared': {
				id: 'tx-live-cleared',
				accountId: 'acc-1',
				cleared: 'Cleared',
				accepted: true
			}
		};
		const socDict: Record<string, unknown> = {
			'tx-newly-reconciled': {
				id: 'tx-newly-reconciled',
				account_id: 'acc-1',
				cleared: 'Cleared',
				accepted: true
			},
			'tx-deleted': {
				id: 'tx-deleted',
				account_id: 'acc-1',
				cleared: 'Cleared',
				accepted: true
			},
			'tx-soc-reconciled-archive': {
				id: 'tx-soc-reconciled-archive',
				account_id: 'acc-1',
				cleared: 'Reconciled',
				accepted: true
			},
			'tx-soc-unapproved': {
				id: 'tx-soc-unapproved',
				account_id: 'acc-1',
				cleared: 'Reconciled',
				accepted: false
			}
		};
		const fallbackSpy = vi.fn(() => [
			{ id: 'tx-fallback', accountId: 'acc-1', cleared: 'Cleared', accepted: true }
		]);

		const candidates = collectCandidateTransactionsForReconcile(
			{
				collectionByEntityId: { dictionaryObj: liveDict },
				serverObjectCollection: { collectionById: { dictionaryObj: socDict } }
			},
			fallbackSpy
		);
		expect(fallbackSpy).not.toHaveBeenCalled();
		expect(candidates.map((c) => (c as { id: string }).id).sort()).toEqual([
			'tx-live-cleared',
			'tx-soc-unapproved'
		]);
	});

	it('parseAccountItem rejects malformed or path-traversal accountId values and accepts safe entity IDs', () => {
		expect(parseAccountItem({ accountId: '../evil/path', name: 'Bad' })).toBeNull();
		expect(parseAccountItem({ accountId: 'acc 1?x=1', name: 'Bad' })).toBeNull();
		expect(parseAccountItem({ accountId: '', name: 'Empty' })).toBeNull();
		expect(parseAccountItem({ accountId: 12345, name: 'NonString' })).toBeNull();

		const valid = parseAccountItem({
			accountId: '11111111-2222-3333-4444-555555555555',
			name: 'Checking'
		});
		expect(valid).not.toBeNull();
		expect(valid?.accountId).toBe('11111111-2222-3333-4444-555555555555');
	});
});

describe('per-account default batch reconcile selection', () => {
	it('sanitizeExcludedAccountsByBudget rejects invalid/prototype keys, deduplicates IDs, and drops empty lists', async () => {
		const { sanitizeExcludedAccountsByBudget } = await import('./settingsService.svelte');
		const input = JSON.parse(
			'{"budget-1":["acc-cash","acc-cash","bad id","__proto__"],"__proto__":["evil"],"bad budget":["acc-1"],"budget-empty":["bad id"],"budget-not-array":"acc-1"}'
		);
		const sanitized = sanitizeExcludedAccountsByBudget(input);
		expect(sanitized).toEqual({
			'budget-1': ['acc-cash']
		});
	});

	it('isolates excluded default accounts per budget and drives defaultSelectedAccountIds and configurableAccounts', async () => {
		const { settingsService } = await import('./settingsService.svelte');
		const { reconcileStore } = await import('./reconcileStore.svelte');

		const prevExcluded = settingsService.reconcileExcludedAccountIds;
		const prevBudgetId = reconcileStore.budgetId;
		const prevList = reconcileStore.accountList;
		const prevIncludeTracking = settingsService.reconcileIncludeTracking;

		try {
			await settingsService.saveSetting('reconcileExcludedAccountIds', {});
			await settingsService.saveSetting('reconcileIncludeTracking', false);

			reconcileStore.budgetId = 'budget-a';
			reconcileStore.accountList = [
				{
					accountId: 'acc-checking',
					name: 'Checking',
					onBudget: true,
					closed: false,
					accountType: 'Checking',
					isLoan: false,
					sortableIndex: 1,
					clearedUnreconciledCount: 3,
					unclearedCount: 0,
					unapprovedCount: 0,
					clearedBalance: 1000,
					isLinked: true,
					isDirectImportError: false,
					directImportBalance: 1000,
					directImportBalanceUpdatedRecently: true,
					bankBalanceMatchesCleared: true,
					lastReconciledAt: null
				},
				{
					accountId: 'acc-cash',
					name: 'Cash',
					onBudget: true,
					closed: false,
					accountType: 'Cash',
					isLoan: false,
					sortableIndex: 2,
					clearedUnreconciledCount: 2,
					unclearedCount: 0,
					unapprovedCount: 0,
					clearedBalance: 500,
					isLinked: false,
					isDirectImportError: false,
					directImportBalance: null,
					directImportBalanceUpdatedRecently: false,
					bankBalanceMatchesCleared: false,
					lastReconciledAt: null
				},
				{
					accountId: 'acc-tracking',
					name: 'Brokerage',
					onBudget: false,
					closed: false,
					accountType: 'OtherAsset',
					isLoan: false,
					sortableIndex: 3,
					clearedUnreconciledCount: 1,
					unclearedCount: 0,
					unapprovedCount: 0,
					clearedBalance: 2000,
					isLinked: false,
					isDirectImportError: false,
					directImportBalance: null,
					directImportBalanceUpdatedRecently: false,
					bankBalanceMatchesCleared: false,
					lastReconciledAt: null
				},
				{
					accountId: 'acc-closed',
					name: 'Old Account',
					onBudget: true,
					closed: true,
					accountType: 'Checking',
					isLoan: false,
					sortableIndex: 4,
					clearedUnreconciledCount: 1,
					unclearedCount: 0,
					unapprovedCount: 0,
					clearedBalance: 0,
					isLinked: false,
					isDirectImportError: false,
					directImportBalance: null,
					directImportBalanceUpdatedRecently: false,
					bankBalanceMatchesCleared: false,
					lastReconciledAt: null
				}
			];

			expect(reconcileStore.defaultSelectedAccountIds).toEqual(['acc-checking', 'acc-cash']);
			expect(reconcileStore.hasExcludedDefaultsInEligible).toBe(false);
			expect(reconcileStore.configurableAccounts.map((a) => a.accountId)).toEqual([
				'acc-checking',
				'acc-cash'
			]);

			await reconcileStore.setAccountExcludedByDefault('acc-cash', true);
			expect(reconcileStore.isAccountExcludedByDefault('acc-cash')).toBe(true);
			expect(reconcileStore.defaultSelectedAccountIds).toEqual(['acc-checking']);
			expect(reconcileStore.hasExcludedDefaultsInEligible).toBe(true);

			// Switching budgets isolates the exclusion list
			reconcileStore.budgetId = 'budget-b';
			expect(reconcileStore.isAccountExcludedByDefault('acc-cash')).toBe(false);
			expect(reconcileStore.defaultSelectedAccountIds).toEqual(['acc-checking', 'acc-cash']);

			// Including tracking accounts surfaces Brokerage in configurableAccounts
			await settingsService.saveSetting('reconcileIncludeTracking', true);
			expect(reconcileStore.configurableAccounts.map((a) => a.accountId)).toEqual([
				'acc-checking',
				'acc-cash',
				'acc-tracking'
			]);

			// Clearing the exclusion removes the empty budget bucket cleanly
			reconcileStore.budgetId = 'budget-a';
			await reconcileStore.setAccountExcludedByDefault('acc-cash', false);
			expect(settingsService.reconcileExcludedAccountIds['budget-a']).toBeUndefined();
			expect(reconcileStore.hasExcludedDefaultsInEligible).toBe(false);
		} finally {
			await settingsService.saveSetting('reconcileExcludedAccountIds', prevExcluded);
			await settingsService.saveSetting('reconcileIncludeTracking', prevIncludeTracking);
			reconcileStore.budgetId = prevBudgetId;
			reconcileStore.accountList = prevList;
		}
	});

	it('resolveEditAccountId prefers recent click, falls back to unique nickname, then URL, and excludes closed/loan accounts', async () => {
		const { resolveEditAccountId } = await import('../../extension/reconcileDom.svelte');
		const base = {
			onBudget: true,
			closed: false,
			accountType: 'Checking',
			isLoan: false,
			sortableIndex: 1,
			clearedUnreconciledCount: 0,
			unclearedCount: 0,
			unapprovedCount: 0,
			clearedBalance: 0,
			isLinked: false,
			isDirectImportError: false,
			directImportBalance: null,
			directImportBalanceUpdatedRecently: false,
			bankBalanceMatchesCleared: false,
			lastReconciledAt: null
		};
		const accountList = [
			{
				...base,
				accountId: '11111111-1111-4111-8111-111111111111',
				name: 'Savings'
			},
			{
				...base,
				accountId: '22222222-2222-4222-8222-222222222222',
				name: 'Savings'
			},
			{
				...base,
				accountId: '33333333-3333-4333-8333-333333333333',
				name: 'Cash',
				accountType: 'Cash'
			},
			{
				...base,
				accountId: '44444444-4444-4444-8444-444444444444',
				name: 'Old Loan',
				isLoan: true
			}
		];

		// Duplicate nickname resolved by recent sidebar click
		expect(
			resolveEditAccountId({
				accountList,
				clickedAccountId: '22222222-2222-4222-8222-222222222222',
				clickedAt: 1000,
				nicknameValue: 'Savings',
				pathname: '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/accounts',
				now: 2500
			})
		).toBe('22222222-2222-4222-8222-222222222222');

		// Unique nickname fallback when no recent click exists
		expect(
			resolveEditAccountId({
				accountList,
				clickedAccountId: null,
				clickedAt: 0,
				nicknameValue: 'Cash',
				pathname: '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/budget',
				now: 10000
			})
		).toBe('33333333-3333-4333-8333-333333333333');

		// URL fallback when duplicate nickname matches active account route
		expect(
			resolveEditAccountId({
				accountList,
				clickedAccountId: null,
				clickedAt: 0,
				nicknameValue: 'Savings',
				pathname:
					'/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/accounts/11111111-1111-4111-8111-111111111111',
				now: 10000
			})
		).toBe('11111111-1111-4111-8111-111111111111');

		// Ambiguous duplicate nickname with no click/URL match returns null
		expect(
			resolveEditAccountId({
				accountList,
				clickedAccountId: null,
				clickedAt: 0,
				nicknameValue: 'Savings',
				pathname: '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/budget',
				now: 10000
			})
		).toBeNull();

		// Loan account is ignored even if clicked/named directly
		expect(
			resolveEditAccountId({
				accountList,
				clickedAccountId: '44444444-4444-4444-8444-444444444444',
				clickedAt: 1000,
				nicknameValue: 'Old Loan',
				pathname: '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/budget',
				now: 2000
			})
		).toBeNull();
	});

	it('short-circuits setAccountExcludedByDefault when state is unchanged to avoid redundant storage writes', async () => {
		const { reconcileStore } = await import('./reconcileStore.svelte');
		const { settingsService } = await import('./settingsService.svelte');

		const prevExcluded = settingsService.reconcileExcludedAccountIds;
		const prevBudgetId = reconcileStore.budgetId;
		const saveSpy = vi.spyOn(settingsService, 'setAccountExcludedFromReconcileDefault');

		try {
			await settingsService.saveSetting('reconcileExcludedAccountIds', {});
			reconcileStore.budgetId = 'budget-noop';
			saveSpy.mockClear();

			// Already included (excluded = false) -> no-op
			await reconcileStore.setAccountExcludedByDefault('acc-1', false);
			expect(saveSpy).not.toHaveBeenCalled();

			// Transition false -> true persists once
			await reconcileStore.setAccountExcludedByDefault('acc-1', true);
			expect(saveSpy).toHaveBeenCalledTimes(1);

			// Duplicate true -> no-op
			await reconcileStore.setAccountExcludedByDefault('acc-1', true);
			expect(saveSpy).toHaveBeenCalledTimes(1);
		} finally {
			saveSpy.mockRestore();
			await settingsService.saveSetting('reconcileExcludedAccountIds', prevExcluded);
			reconcileStore.budgetId = prevBudgetId;
		}
	});
});
