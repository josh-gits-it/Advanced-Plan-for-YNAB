import type { Category } from '$lib/db';

export function generateCategorySimulatedTransactions(
	categoryName: string,
	monthStr: string,
	absVal: number
) {
	const txList: Array<{ date: string; payee: string; memo: string; amount: number }> = [];
	const [year, month] = monthStr.split('-');
	const dayString = (day: number) => `${year}-${month}-${String(day).padStart(2, '0')}`;

	const catLower = categoryName.toLowerCase();
	let payees = ['General Retailer', 'Online Merchant', 'Corner Store'];
	let memos = ['Regular expense', 'Monthly charge', 'Uncategorized'];

	if (catLower.includes('groceries')) {
		payees = ['Whole Foods Market', 'Kroger Supermarket', "Trader Joe's", 'Local Farmers Market'];
		memos = [
			'Weekly grocery haul',
			'Stocking pantry',
			'Fresh produce',
			'Snacks & organic vegetables'
		];
	} else if (
		catLower.includes('electric') ||
		catLower.includes('power') ||
		catLower.includes('utility')
	) {
		payees = ['Metropolitan Electric Utility'];
		memos = ['Grid usage & service charge'];
	} else if (catLower.includes('water') || catLower.includes('sewer')) {
		payees = ['Municipal Water District'];
		memos = ['Water consumption billing'];
	} else if (catLower.includes('rent') || catLower.includes('mortgage')) {
		payees = ['Apex Property Holdings'];
		memos = ['Residential lease payment'];
	} else if (
		catLower.includes('internet') ||
		catLower.includes('cable') ||
		catLower.includes('phone')
	) {
		payees = ['Gigabit Fiber Broadband', 'Apex Wireless'];
		memos = ['High-speed internet bill', 'Unlimited cell plan service'];
	} else if (catLower.includes('auto') || catLower.includes('gas') || catLower.includes('fuel')) {
		payees = ['Shell Fueling Station', 'ExxonMobil Store', 'Chevron Gas'];
		memos = ['Fuel fill-up', 'Premium unleaded auto fuel', 'Highway toll recharge'];
	} else if (
		catLower.includes('dining') ||
		catLower.includes('restaurants') ||
		catLower.includes('food')
	) {
		payees = [
			'The Daily Grind Cafe',
			'Bella Italia Ristorante',
			'Tokyo Sushi Express',
			'UberEats Delivery'
		];
		memos = [
			'Morning espresso & bagel',
			'Dinner with client',
			'Sushi bento box lunch',
			'Weekend delivery order'
		];
	} else if (
		catLower.includes('medical') ||
		catLower.includes('health') ||
		catLower.includes('doctor')
	) {
		payees = ['Walgreens Pharmacy', 'Community Health Clinic', 'Downtown Dental Care'];
		memos = ['Prescription refill', 'Annual physical exam co-pay', 'Routine dental cleaning'];
	} else if (
		catLower.includes('subs') ||
		catLower.includes('software') ||
		catLower.includes('netflix') ||
		catLower.includes('spotify')
	) {
		payees = ['Netflix Inc.', 'Spotify Premium', 'GitHub Premium', 'Google One Cloud'];
		memos = [
			'4K Family streaming service',
			'Unlimited audio music plan',
			'Developer premium organization seat',
			'1TB cloud storage flat rate'
		];
	}

	const numTransactions = absVal > 150 ? Math.floor(Math.random() * 2) + 2 : 1;
	let remaining = absVal;

	for (let i = 0; i < numTransactions; i++) {
		const date = dayString(Math.floor(Math.random() * 20) + 5);
		const payee = payees[i % payees.length];
		const memo = memos[Math.floor(Math.random() * memos.length)];

		let amount: number;
		if (i === numTransactions - 1) {
			amount = remaining;
		} else {
			amount = parseFloat((remaining * (0.25 + Math.random() * 0.4)).toFixed(2));
			remaining = parseFloat((remaining - amount).toFixed(2));
		}

		txList.push({
			date,
			payee,
			memo,
			amount
		});
	}

	return txList;
}

export function generateSimulatedTransactions(
	_id: string,
	name: string,
	monthStr: string,
	activityVal: number,
	isGroup: boolean = false,
	groupCats: Category[] = []
) {
	const txList: Array<{ date: string; payee: string; memo: string; amount: number }> = [];
	const absVal = Math.abs(activityVal);

	if (isGroup) {
		if (groupCats.length > 0) {
			let remainingVal = absVal;
			const activeCats = groupCats.filter(() => Math.random() > 0.3 || groupCats.length === 1);
			const targetCats = activeCats.length > 0 ? activeCats : [groupCats[0]];

			targetCats.forEach((cat, index) => {
				let catVal: number;
				if (index === targetCats.length - 1) {
					catVal = remainingVal;
				} else {
					catVal = parseFloat((remainingVal * (0.2 + Math.random() * 0.5)).toFixed(2));
					remainingVal = parseFloat((remainingVal - catVal).toFixed(2));
				}

				if (catVal > 0) {
					const subList = generateCategorySimulatedTransactions(cat.name, monthStr, catVal);
					subList.forEach((tx) => {
						txList.push({
							date: tx.date,
							payee: `[${cat.name}] ${tx.payee}`,
							memo: tx.memo,
							amount: tx.amount
						});
					});
				}
			});
		}
	} else {
		const subList = generateCategorySimulatedTransactions(name, monthStr, absVal);
		subList.forEach((tx) => {
			txList.push({
				date: tx.date,
				payee: tx.payee,
				memo: tx.memo,
				amount: tx.amount
			});
		});
	}

	const mockAccounts = [
		'Citi Custom Cash',
		'Citi CostCo Visa Card',
		'Citi Double Cash Card',
		'Cash',
		'Walmart OnePlus Card'
	];
	const finalSign = activityVal < 0 ? -1 : 1;
	return txList
		.map((tx, idx) => ({
			...tx,
			id: `mock-tx-${idx}`,
			accountId: `mock-acc-${idx % mockAccounts.length}`,
			accountName: mockAccounts[idx % mockAccounts.length],
			amount: Math.abs(tx.amount) * finalSign
		}))
		.sort((a, b) => b.date.localeCompare(a.date));
}
