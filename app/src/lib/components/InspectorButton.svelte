<script lang="ts">
	interface Props {
		label: string;
		value: string | number;
		disabled?: boolean;
		theme?: 'default' | 'highlight';
		valueClass?: string;
		onclick: () => void;
	}

	let {
		label,
		value,
		disabled = false,
		theme = 'default',
		valueClass = '',
		onclick
	}: Props = $props();
</script>

<button
	type="button"
	{onclick}
	{disabled}
	class="flex w-full cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left text-[11px] font-bold transition duration-150 disabled:cursor-not-allowed disabled:opacity-50
		{theme === 'highlight'
		? 'bg-indigo-550/[0.03] border-indigo-950/40 text-indigo-300 hover:border-indigo-500/60 hover:bg-indigo-500/[0.08]'
		: 'border-slate-800/80 bg-slate-950/40 text-slate-400 hover:border-slate-700/60 hover:bg-slate-900/20 hover:text-slate-350'}"
>
	<span>{label}</span>
	<span
		class="font-mono {valueClass
			? valueClass
			: theme === 'highlight'
				? 'text-indigo-400'
				: 'text-slate-200'}">{value}</span
	>
</button>
