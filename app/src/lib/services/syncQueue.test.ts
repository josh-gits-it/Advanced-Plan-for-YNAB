import { describe, expect, it, vi } from 'vitest';
import { roundToCent } from './targetAndAutoAssignEngine';

vi.mock('../db', () => ({
	db: {},
	isBudgetAssignmentItem: () => false
}));

vi.mock('./budgetRepository.svelte', () => ({
	budgetRepository: {},
	adjustOptimisticGoalUnderFunded: vi.fn()
}));

vi.mock('./emberSync.svelte', () => ({
	emberSync: {}
}));

vi.mock('./ynabSync', () => ({
	ingestYnabBudget: vi.fn()
}));

const { syncManager } = await import('./syncQueue.svelte');

function sumCents(values: number[]): number {
	return values.reduce((acc, v) => acc + Math.round(v * 100), 0);
}

describe('syncManager.calculateRatioDistribution', () => {
	it('returns an empty array for zero categories', () => {
		expect(syncManager.calculateRatioDistribution(100, [])).toEqual([]);
	});

	it('conserves exact cents across repeating-decimal splits', () => {
		const evenThirds = syncManager.calculateRatioDistribution(100, [10, 10, 10]);
		expect(evenThirds).toHaveLength(3);
		expect(sumCents(evenThirds)).toBe(10000);
		expect(evenThirds).toEqual([33.34, 33.33, 33.33]);

		const weighted = syncManager.calculateRatioDistribution(100, [10, 20, 30]);
		expect(sumCents(weighted)).toBe(10000);
		expect(weighted).toEqual([16.67, 33.33, 50]);

		const oneCent = syncManager.calculateRatioDistribution(0.01, [1, 2, 3]);
		expect(sumCents(oneCent)).toBe(1);
	});

	it('falls back to even distribution with exact cent conservation when all spendings are 0', () => {
		const result = syncManager.calculateRatioDistribution(100, [0, 0, 0]);
		expect(result).toEqual([33.34, 33.33, 33.33]);
		expect(sumCents(result)).toBe(10000);
	});

	it('handles single category and zero total', () => {
		expect(syncManager.calculateRatioDistribution(123.45, [50])).toEqual([123.45]);
		expect(syncManager.calculateRatioDistribution(0, [10, 20, 30])).toEqual([0, 0, 0]);
	});
});

describe('syncManager.calculateDrawdownDistribution', () => {
	it('returns an empty array for zero categories', () => {
		expect(syncManager.calculateDrawdownDistribution([], [], 50)).toEqual([]);
	});

	it('draws down proportionally from positive balances and conserves exact cents', () => {
		const result = syncManager.calculateDrawdownDistribution([100, 100, 100], [100, 100, 100], 100);
		expect(sumCents(result)).toBe(20000);
		expect(result.every((v) => v >= 0)).toBe(true);
	});

	it('skips overspent (negative balance) categories when positive balances exist', () => {
		// Category 0 is overspent (-50), Categories 1 & 2 hold positive balances (50, 150)
		const result = syncManager.calculateDrawdownDistribution([100, 100, 200], [-50, 50, 150], 40);
		expect(result[0]).toBe(100);
		expect(result[1]).toBe(90);
		expect(result[2]).toBe(170);
		expect(sumCents(result)).toBe(36000);
	});

	it('falls back to oldAssignments when all balances are non-positive', () => {
		const result = syncManager.calculateDrawdownDistribution([100, 200], [-10, 0], 30);
		expect(result).toEqual([90, 180]);
		expect(sumCents(result)).toBe(27000);
	});

	it('handles zero reduction, single category, and zeroed inputs', () => {
		expect(syncManager.calculateDrawdownDistribution([75.25], [75.25], 25.25)).toEqual([50]);
		expect(syncManager.calculateDrawdownDistribution([40, 60], [40, 60], 0)).toEqual([40, 60]);
		expect(syncManager.calculateDrawdownDistribution([0, 0], [0, 0], 10)).toEqual([0, 0]);
	});
});

describe('syncManager.calculateEqualDistribution', () => {
	it('returns an empty array for zero categories', () => {
		expect(syncManager.calculateEqualDistribution(100, [])).toEqual([]);
	});

	it('splits equally with exact cent conservation when unconstrained', () => {
		const result = syncManager.calculateEqualDistribution(100, [10, 10, 10]);
		expect(result).toEqual([33.34, 33.33, 33.33]);
		expect(sumCents(result)).toBe(10000);
	});

	it('respects high-spending floor constraints and distributes remainder equally', () => {
		const singleConstrained = syncManager.calculateEqualDistribution(100, [70, 10, 10]);
		expect(singleConstrained).toEqual([70, 15, 15]);
		expect(sumCents(singleConstrained)).toBe(10000);

		const multiConstrained = syncManager.calculateEqualDistribution(100, [50, 35, 5]);
		expect(multiConstrained).toEqual([50, 35, 15]);
		expect(sumCents(multiConstrained)).toBe(10000);

		const fractionalRemainder = syncManager.calculateEqualDistribution(100, [50, 5, 5, 5]);
		expect(fractionalRemainder[0]).toBe(50);
		expect(sumCents(fractionalRemainder)).toBe(10000);
		expect(fractionalRemainder.every((v, i) => v >= [50, 5, 5, 5][i])).toBe(true);
	});

	it('handles shortage (totalSpending > totalAmount) without producing negative assignments', () => {
		const uniformShortage = syncManager.calculateEqualDistribution(90, [40, 40, 40]);
		expect(uniformShortage).toEqual([30, 30, 30]);
		expect(sumCents(uniformShortage)).toBe(9000);

		const clamped = syncManager.calculateEqualDistribution(50, [100, 10]);
		expect(clamped[0]).toBe(70);
		expect(clamped[1]).toBe(0);
		expect(clamped.every((v) => v >= 0)).toBe(true);
	});

	it('handles single category and zero total', () => {
		expect(syncManager.calculateEqualDistribution(85.5, [20])).toEqual([85.5]);
		expect(syncManager.calculateEqualDistribution(0, [0, 0])).toEqual([0, 0]);
		expect(
			roundToCent(
				syncManager.calculateEqualDistribution(0.01, [0, 0, 0]).reduce((a, b) => a + b, 0)
			)
		).toBe(0.01);
	});
});
