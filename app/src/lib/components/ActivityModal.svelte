<script lang="ts">
	import {
		formatCurrencyWithSymbol,
		formatMonthHeader,
		cleanPayeeName,
		formatDateDisplay
	} from '$lib/utils';
	import { RefreshCw, CheckCircle } from '@lucide/svelte';

	interface ModalTransaction {
		id?: string;
		rowKey?: string;
		accountId?: string | null;
		accountName?: string;
		date: string;
		payee: unknown;
		memo?: string;
		amount: number;
		isScheduled?: boolean;
	}

	interface Props {
		selectedCategoryName: string;
		selectedTxMonth: string;
		isLoadingTransactions: boolean;
		modalTransactions: ModalTransaction[];
		position: {
			top: number;
			left: number;
			arrowLeft: number;
			arrowPosition: 'top' | 'bottom';
		};
		modalHeight?: number;
		onClose: () => void;
		onTransactionClick: (tx: ModalTransaction) => void;
	}

	let {
		selectedCategoryName,
		selectedTxMonth,
		isLoadingTransactions,
		modalTransactions,
		position,
		modalHeight = $bindable(0),
		onClose,
		onTransactionClick
	}: Props = $props();

	function handleModalTableWheel(e: WheelEvent) {
		// Stop event from bubbling up to tableScrollContainer's onwheel listener
		e.stopPropagation();

		// If horizontal wheel/trackpad swipe is dominant, prevent default to avoid shifting month columns
		if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			e.preventDefault();
			return;
		}

		const target = e.target as HTMLElement | null;
		const scrollContainer = target?.closest('.ynab-table-wrapper') as HTMLElement | null;

		if (!scrollContainer) {
			// Cursor is over a non-scrollable part of the popup (header, breakdown panel, buttons, empty area)
			e.preventDefault();
			return;
		}

		const { scrollTop, scrollHeight, clientHeight } = scrollContainer;
		const isScrollable = scrollHeight > clientHeight;

		if (!isScrollable) {
			// Content fits completely without scrollbar; prevent wheel from scrolling background budget table
			e.preventDefault();
			return;
		}

		const isScrollingDown = e.deltaY > 0;
		const isScrollingUp = e.deltaY < 0;
		const isAtTop = scrollTop <= 0.5;
		const isAtBottom = Math.ceil(scrollTop + clientHeight) >= scrollHeight - 1;

		if ((isScrollingDown && isAtBottom) || (isScrollingUp && isAtTop)) {
			// Prevent overscroll chaining to background budget table
			e.preventDefault();
		}
	}
</script>

<!-- Fullscreen overlay to capture click-outside events -->
<div
	class="modal-overlay active ynab-u modal-popup modal-budget-activity"
	role="presentation"
	onclick={onClose}
>
	<!-- YNAB Native-style Activity Modal Dialog Box -->
	<div
		class="modal"
		role="dialog"
		aria-modal="true"
		tabindex="-1"
		style="top: {position.top}px; left: {position.left}px; width: 520px;"
		onclick={(e) => e.stopPropagation()}
		onkeydown={(e) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				onClose();
			} else {
				e.stopPropagation();
			}
		}}
		onwheel={handleModalTableWheel}
		bind:clientHeight={modalHeight}
	>
		<div class="modal-content">
			<div class="activity-header">Activity</div>
			<div class="activity-subheader">
				{selectedCategoryName} &bull; {formatMonthHeader(selectedTxMonth)}
			</div>

			{#if isLoadingTransactions}
				<div
					class="flex animate-pulse flex-col items-center justify-center py-12 text-center select-none"
				>
					<RefreshCw class="mb-3 h-8 w-8 animate-spin text-[color:var(--labelSecondary)]" />
					<p class="text-xs font-semibold text-[color:var(--labelSecondary)]">
						Loading transactions...
					</p>
				</div>
			{:else if modalTransactions.length === 0}
				<div class="flex flex-col items-center justify-center py-8 text-center select-none">
					<CheckCircle class="mb-2 h-10 w-10 opacity-30" />
					<p class="text-sm font-semibold text-[color:var(--labelSecondary)]">
						No Activity This Month
					</p>
				</div>
			{:else}
				<div class="ynab-table-wrapper">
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
							{#each modalTransactions as tx, idx (tx.rowKey || (tx.isScheduled && tx.id ? `${tx.id}_${tx.date}_${idx}` : tx.id) || `${tx.accountName}_${tx.date}_${tx.amount}_${idx}`)}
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
									<td class="ynab-table-col user-data account-column" title={tx.accountName}
										>{tx.accountName}</td
									>
									<td class="ynab-table-col user-data date-column">{formatDateDisplay(tx.date)}</td>
									<td class="ynab-table-col user-data" title={cleanPayeeName(tx.payee)}
										>{cleanPayeeName(tx.payee)}</td
									>
									<td class="ynab-table-col user-data" title={tx.memo}>{tx.memo}</td>
									<td
										class="ynab-table-col user-data amount-column tabular-nums {tx.amount < 0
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

			<div class="modal-actions">
				<button onclick={onClose} class="ynab-button primary" type="button"> Close </button>
			</div>
		</div>

		<!-- Tooltip Arrow -->
		{#if position.arrowPosition === 'top'}
			<svg
				class="modal-arrow arrow-top"
				viewBox="0 0 100 100"
				preserveAspectRatio="none"
				style="left: {position.arrowLeft}px; height: 0.9375rem; width: 1.875rem; bottom: calc(100% - 1px); top: auto;"
			>
				<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z"></path>
			</svg>
		{:else}
			<svg
				class="modal-arrow arrow-bottom"
				viewBox="0 0 100 100"
				preserveAspectRatio="none"
				style="left: {position.arrowLeft}px; height: 0.9375rem; width: 1.875rem; top: calc(100% - 1px); bottom: auto;"
			>
				<path d="M 0 100 L 50 0 L 100 100 L 0 100 Z" transform="rotate(180 50 50)"></path>
			</svg>
		{/if}
	</div>
</div>
