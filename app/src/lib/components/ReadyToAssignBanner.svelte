<script lang="ts">
	import { tick } from 'svelte';
	import { formatCurrencyWithSymbol, cleanPayeeName, formatDateDisplay } from '$lib/utils';
	import { settingsService } from '$lib/services/settingsService.svelte';
	import { handleModalTableWheel } from '$lib/components/modalWheel';
	import { X, ArrowLeft, RefreshCw } from '@lucide/svelte';
	import { fade } from 'svelte/transition';

	interface BannerTransaction {
		id?: string;
		rowKey?: string;
		accountId?: string | null;
		accountName?: string;
		date: string;
		payee: string;
		memo?: string;
		amount: number;
		isScheduled?: boolean;
	}

	interface Props {
		mDate: string;
		breakdown: {
			total: number;
			rolloverRta: number;
			hasScheduledDot?: boolean;
			prevMonthStr?: string;
			leftover: number;
			nativeLeftover?: number;
			overspendingPrev: number;
			assignedThis: number;
			inflow: number;
			assignedFuture: number;
			scheduledInflow?: number;
		};
		isOpen: boolean;
		showTransactions: boolean;
		isLoadingTransactions: boolean;
		transactions: BannerTransaction[];
		onToggle: (e: MouseEvent | KeyboardEvent) => void;
		onClose: () => void;
		onBackToBreakdown: () => void;
		onLoadInflowTransactions: () => void;
		onTransactionClick: (tx: BannerTransaction) => void;
	}

	let {
		mDate,
		breakdown,
		isOpen,
		showTransactions,
		isLoadingTransactions,
		transactions,
		onToggle,
		onClose,
		onBackToBreakdown,
		onLoadInflowTransactions,
		onTransactionClick
	}: Props = $props();

	let dialogRef = $state<HTMLDivElement | null>(null);

	$effect(() => {
		if (!isOpen) return;
		const previousFocus =
			document.activeElement instanceof HTMLElement ? document.activeElement : null;
		let cancelled = false;
		void tick().then(() => {
			if (!cancelled) {
				dialogRef?.focus();
			}
		});
		return () => {
			cancelled = true;
			const activeEl = document.activeElement;
			if (
				previousFocus &&
				previousFocus.isConnected &&
				(!activeEl || activeEl === document.body || dialogRef?.contains(activeEl))
			) {
				previousFocus.focus();
			}
		};
	});
</script>

<div class="relative flex w-full flex-col items-center px-2" data-rta-container>
	<div class="budget-header-item budget-header-totals relative w-full">
		<div class="flex w-full items-stretch gap-1.5">
			<!-- Total RTA Card -->
			{#if settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rta-only'}
				<div
					class="to-be-budgeted {breakdown.total > 0
						? 'is-positive'
						: breakdown.total < 0
							? 'is-negative'
							: 'is-zero'} relative flex-1 cursor-pointer"
					onclick={(e) => onToggle(e)}
					role="button"
					tabindex="0"
					aria-expanded={isOpen}
					aria-controls="rta-popup-{mDate}"
					aria-haspopup="dialog"
					onkeydown={(e) => {
						if (e.key === 'Enter' || e.key === ' ') {
							e.preventDefault();
							onToggle(e);
						}
					}}
					title={breakdown.hasScheduledDot ? 'Includes scheduled transactions (planning)' : ''}
				>
					{#if breakdown.hasScheduledDot}
						<span class="scheduled-indicator-dot"></span>
					{/if}
					<div class="to-be-budgeted-heading-wrapper">
						<div id="rta-heading-total-{mDate}" class="to-be-budgeted-heading">
							<span class="to-be-budgeted-amount select-none">
								<span
									class="user-data currency {breakdown.total > 0
										? 'positive'
										: breakdown.total < 0
											? 'negative'
											: 'zero'} tabular-nums"
								>
									{formatCurrencyWithSymbol(breakdown.total)}
								</span>
								<svg class="ynab-new-icon" width="10" height="10" aria-hidden="true">
									<use href="#icon_sprite_info_circle_fill"></use>
								</svg>
							</span>
							<span class="to-be-budgeted-label select-none">Ready to Assign</span>
						</div>
					</div>
				</div>
			{/if}

			<!-- Rollover RTA Card -->
			{#if settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rollover-only'}
				<div
					class="to-be-budgeted {breakdown.rolloverRta > 0
						? 'is-positive'
						: breakdown.rolloverRta < 0
							? 'is-negative'
							: 'is-zero'} relative flex-1 cursor-pointer"
					onclick={(e) => onToggle(e)}
					role="button"
					tabindex="0"
					aria-expanded={isOpen}
					aria-controls="rta-popup-{mDate}"
					aria-haspopup="dialog"
					onkeydown={(e) => {
						if (e.key === 'Enter' || e.key === ' ') {
							e.preventDefault();
							onToggle(e);
						}
					}}
					title={breakdown.hasScheduledDot ? 'Includes scheduled transactions (planning)' : ''}
				>
					{#if breakdown.hasScheduledDot}
						<span class="scheduled-indicator-dot"></span>
					{/if}
					<div class="to-be-budgeted-heading-wrapper">
						<div id="rta-heading-rollover-{mDate}" class="to-be-budgeted-heading">
							<span class="to-be-budgeted-amount select-none">
								<span
									class="user-data currency {breakdown.rolloverRta > 0
										? 'positive'
										: breakdown.rolloverRta < 0
											? 'negative'
											: 'zero'} tabular-nums"
								>
									{formatCurrencyWithSymbol(breakdown.rolloverRta)}
								</span>
								<svg class="ynab-new-icon" width="10" height="10" aria-hidden="true">
									<use href="#icon_sprite_info_circle_fill"></use>
								</svg>
							</span>
							<span class="to-be-budgeted-label select-none">Rollover RTA</span>
						</div>
					</div>
				</div>
			{/if}
		</div>

		{#if isOpen}
			<div
				bind:this={dialogRef}
				id="rta-popup-{mDate}"
				role="dialog"
				aria-label="Ready to Assign breakdown"
				tabindex="-1"
				onkeydown={(e) => {
					if (e.key === 'Escape') {
						e.preventDefault();
						e.stopPropagation();
						onClose();
					}
				}}
				transition:fade={{ duration: 100 }}
				class="ynab-multimonth-note-popover absolute {showTransactions
					? 'showing-transactions'
					: ''}"
				style="display: block !important; position: absolute !important;"
				onwheel={handleModalTableWheel}
			>
				<div class="rta-popup-inner" style="overflow: hidden; width: 100%;">
					<div
						class="rta-popup-wrapper"
						style="width: 200%; transform: translateX({showTransactions
							? '-50%'
							: '0'}); display: flex; transition: transform 0.25s ease-in-out;"
					>
						<!-- PANEL 1: BREAKDOWN -->
						<div
							class="rta-popup-panel"
							style="width: 50%; flex-shrink: 0; box-sizing: border-box;"
						>
							<div class="flex w-full flex-col space-y-3.5 text-left font-sans select-none">
								<div
									class="flex items-center justify-between border-b border-[var(--ynab-border-default)] pb-2.5"
								>
									<span
										class="font-sans text-[11px] font-extrabold tracking-wider text-[var(--ynab-color-accent)] uppercase"
										>RTA Breakdown & Rollover</span
									>
									<button
										type="button"
										aria-label="Close breakdown"
										onclick={(e) => {
											e.stopPropagation();
											onClose();
										}}
										class="cursor-pointer rounded-lg border border-[var(--ynab-border-default)] p-1 text-[var(--ynab-color-text-secondary)] transition hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)]"
									>
										<X class="h-3.5 w-3.5" />
									</button>
								</div>

								<div
									class="flex flex-col space-y-3 text-xs text-[var(--ynab-color-text-secondary)]"
								>
									<div class="flex items-center justify-between">
										<span class="relative pr-4 font-medium">
											Left over from {breakdown.prevMonthStr}
											{#if breakdown.hasScheduledDot && Math.abs(breakdown.leftover - (breakdown.nativeLeftover ?? 0)) > 0.001}
												<span
													class="scheduled-indicator-dot"
													style="top: 4px !important; right: 0px !important;"
												></span>
											{/if}
										</span>
										<span
											class="font-mono font-bold text-[var(--ynab-color-text-primary)] tabular-nums"
										>
											{formatCurrencyWithSymbol(breakdown.leftover)}
										</span>
									</div>
									{#if breakdown.overspendingPrev > 0}
										<div class="flex items-center justify-between">
											<span class="font-medium">Overspending in {breakdown.prevMonthStr}</span>
											<span
												class="font-mono font-bold text-[var(--ynab-color-negative)] tabular-nums"
											>
												{formatCurrencyWithSymbol(-Math.abs(breakdown.overspendingPrev))}
											</span>
										</div>
									{/if}
									<div class="flex items-center justify-between">
										<span class="font-medium">Assigned this month</span>
										<span
											class="font-mono font-bold text-[var(--ynab-color-text-primary)] tabular-nums"
										>
											{-breakdown.assignedThis > 0 ? '+' : ''}{formatCurrencyWithSymbol(
												-breakdown.assignedThis
											)}
										</span>
									</div>

									<!-- Rollover RTA Highlight -->
									{#if settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rollover-only'}
										<div
											class="flex items-center justify-between rounded-lg border border-[color-mix(in_srgb,var(--ynab-color-accent)_22%,transparent)] bg-[color-mix(in_srgb,var(--ynab-color-accent)_8%,transparent)] px-2 py-1.5"
										>
											<span class="font-bold text-[var(--ynab-color-accent)]">Rollover RTA</span>
											<span
												class="font-mono font-bold text-[var(--ynab-color-accent)] tabular-nums"
											>
												{formatCurrencyWithSymbol(breakdown.rolloverRta)}
											</span>
										</div>
									{/if}

									<div
										class="flex items-center justify-between border-t border-[var(--ynab-border-default)] pt-1"
									>
										<span class="relative pr-4 font-medium">
											Inflow this month
											{#if breakdown.hasScheduledDot && (breakdown.scheduledInflow ?? 0) > 0}
												<span
													class="scheduled-indicator-dot"
													style="top: 4px !important; right: 0px !important;"
												></span>
											{/if}
										</span>
										{#if breakdown.inflow !== 0}
											<button
												type="button"
												onclick={(e) => {
													e.stopPropagation();
													onLoadInflowTransactions();
												}}
												class="cursor-pointer border-0 bg-transparent p-0 font-mono font-bold text-[var(--ynab-color-positive)] tabular-nums underline transition hover:opacity-80"
											>
												{breakdown.inflow > 0 ? '+' : ''}{formatCurrencyWithSymbol(
													breakdown.inflow
												)}
											</button>
										{:else}
											<span
												class="font-mono font-bold text-[var(--ynab-color-positive)] tabular-nums"
											>
												{breakdown.inflow > 0 ? '+' : ''}{formatCurrencyWithSymbol(
													breakdown.inflow
												)}
											</span>
										{/if}
									</div>
									<div class="flex items-center justify-between">
										<span class="font-medium">Assigned in future months</span>
										<span
											class="font-mono font-bold text-[var(--ynab-color-text-primary)] tabular-nums"
										>
											{-breakdown.assignedFuture > 0 ? '+' : ''}{formatCurrencyWithSymbol(
												-breakdown.assignedFuture
											)}
										</span>
									</div>
								</div>

								{#if settingsService.rtaDisplay === 'both' || settingsService.rtaDisplay === 'rta-only'}
									<div
										class="flex items-center justify-between border-t border-[var(--ynab-border-default)] pt-3 select-text"
									>
										<span
											class="font-sans text-[12.5px] font-extrabold text-[var(--ynab-color-text-primary)]"
											>Total RTA</span
										>
										<span
											class="font-mono text-[14.5px] font-black tabular-nums {breakdown.total > 0
												? 'text-[var(--ynab-color-positive)]'
												: breakdown.total === 0
													? 'text-[var(--ynab-color-text-secondary)]'
													: 'text-[var(--ynab-color-negative)]'}"
										>
											{formatCurrencyWithSymbol(breakdown.total)}
										</span>
									</div>
								{/if}
							</div>
						</div>

						<!-- PANEL 2: TRANSACTIONS LIST -->
						<div
							class="rta-popup-panel"
							style="width: 50%; flex-shrink: 0; box-sizing: border-box; display: flex; flex-direction: column; height: 100%;"
						>
							<div class="flex h-full w-full flex-col text-left font-sans">
								<div class="flex items-center justify-between pb-2">
									<button
										type="button"
										onclick={(e) => {
											e.stopPropagation();
											onBackToBreakdown();
										}}
										class="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-[11px] font-extrabold tracking-wider text-[var(--ynab-color-accent)] uppercase transition hover:opacity-80"
									>
										<ArrowLeft class="h-3.5 w-3.5" />
										Back
									</button>
									<button
										type="button"
										aria-label="Close breakdown"
										onclick={(e) => {
											e.stopPropagation();
											onClose();
										}}
										class="cursor-pointer rounded-lg border border-[var(--ynab-border-default)] p-1 text-[var(--ynab-color-text-secondary)] transition hover:bg-[var(--ynab-color-surface)] hover:text-[var(--ynab-color-text-primary)]"
									>
										<X class="h-3.5 w-3.5" />
									</button>
								</div>

								<div
									class="flex-1 space-y-2 pr-1 text-xs"
									style="overflow: visible !important; max-height: none !important;"
								>
									{#if isLoadingTransactions}
										<div
											class="flex animate-pulse flex-col items-center justify-center py-12 text-center"
										>
											<RefreshCw
												class="mb-2 h-5 w-5 animate-spin text-[var(--ynab-color-text-secondary)]"
											/>
											<p class="text-[10px] font-semibold text-[var(--ynab-color-text-secondary)]">
												Loading transactions...
											</p>
										</div>
									{:else if transactions.length === 0}
										<div class="flex flex-col items-center justify-center py-12 text-center">
											<p class="text-xs font-semibold text-[var(--ynab-color-text-secondary)]">
												No Inflow Transactions
											</p>
										</div>
									{:else}
										<div
											class="ynab-table-wrapper"
											style="max-height: 220px !important; overflow-y: auto !important; overscroll-behavior: contain !important;"
										>
											<table class="ynab-table ynab-table-5-col">
												<colgroup>
													<col style="width: 20%;" />
													<col style="width: 20%;" />
													<col style="width: 20%;" />
													<col style="width: 20%;" />
													<col style="width: 20%;" />
												</colgroup>
												<thead class="ynab-table-head">
													<tr class="ynab-table-row">
														<th class="ynab-table-col user-data">Account</th>
														<th class="ynab-table-col user-data is-sorting">Date</th>
														<th class="ynab-table-col user-data">Payee</th>
														<th class="ynab-table-col user-data">Memo</th>
														<th class="ynab-table-col user-data amount-column">Amount</th>
													</tr>
												</thead>
												<tbody class="ynab-table-body">
													{#each transactions as tx, idx (tx.rowKey || (tx.isScheduled && tx.id ? `${tx.id}_${tx.date}_${idx}` : tx.id) || `${tx.accountName}_${tx.date}_${tx.amount}_${idx}`)}
														<tr
															class="budget-activity ynab-table-row {tx.id
																? 'cursor-pointer'
																: ''} {tx.isScheduled ? 'italic opacity-60' : ''}"
															tabindex={tx.id ? 0 : undefined}
															onclick={() => onTransactionClick(tx)}
															onkeydown={(e) => {
																if (tx.id && (e.key === 'Enter' || e.key === ' ')) {
																	e.preventDefault();
																	onTransactionClick(tx);
																}
															}}
															title={tx.id ? 'Click to view in YNAB register' : ''}
														>
															<td
																class="ynab-table-col user-data account-column"
																title={tx.accountName}>{tx.accountName}</td
															>
															<td class="ynab-table-col user-data date-column"
																>{formatDateDisplay(tx.date)}</td
															>
															<td class="ynab-table-col user-data" title={cleanPayeeName(tx.payee)}
																>{cleanPayeeName(tx.payee)}</td
															>
															<td class="ynab-table-col user-data" title={tx.memo}>{tx.memo}</td>
															<td
																class="ynab-table-col user-data amount-column tabular-nums {tx.amount <
																0
																	? 'negative'
																	: tx.amount > 0
																		? 'positive'
																		: ''}"
																title={formatCurrencyWithSymbol(tx.amount)}
															>
																{formatCurrencyWithSymbol(tx.amount)}
															</td>
														</tr>
													{/each}
												</tbody>
											</table>
										</div>
									{/if}
								</div>
							</div>
						</div>
					</div>
				</div>

				<!-- Modal Arrow pointing up -->
				<svg class="modal-arrow" viewBox="0 0 100 100" preserveAspectRatio="none">
					<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path>
				</svg>
			</div>
		{/if}
	</div>
</div>
