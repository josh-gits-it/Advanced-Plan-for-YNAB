import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

const playwright = require(path.resolve(__dirname, '../../../../app/node_modules/playwright'));
const { chromium } = playwright;

const workspaceRoot = path.resolve(__dirname, '../../../../');
const extensionPath = path.resolve(workspaceRoot, 'extension');
const tempProfileDir = path.resolve(workspaceRoot, '.cache/playwright-profiler-profile');

if (!fs.existsSync(tempProfileDir)) {
  fs.mkdirSync(tempProfileDir, { recursive: true });
}

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function runBenchmark() {
  console.log('🚀 Starting Comprehensive Budget Load Performance Profiler in Chrome...');
  console.log(`📁 Extension Path: ${extensionPath}`);

  const launchOptions = {
    headless: false,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--no-first-run',
      '--enable-automation'
    ]
  };

  if (fs.existsSync(chromePath)) {
    launchOptions.executablePath = chromePath;
  }

  const context = await chromium.launchPersistentContext(tempProfileDir, launchOptions);
  const page = await context.newPage();

  const contentCss = fs.readFileSync(path.join(extensionPath, 'content.css'), 'utf8');
  const contentJs = fs.readFileSync(path.join(extensionPath, 'content.js'), 'utf8');

  // Create a minimal HTML page that simulates YNAB's DOM structure
  const htmlHarness = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>YNAB Benchmark Harness</title>
        <style>
          :root {
            --ynab-color-background: #ffffff;
            --ynab-color-surface: #f4f5f7;
            --ynab-color-text-primary: #191818;
            --ynab-color-text-secondary: #6e6d7a;
            --ynab-color-accent: #3b82f6;
            --ynab-border-default: #e2e8f0;
            --ynab-color-positive: #10b981;
            --ynab-color-negative: #ef4444;
            --ynab-color-warning: #f59e0b;
          }
          body, html { margin: 0; padding: 0; width: 100vw; height: 100vh; overflow: hidden; font-family: Figtree, sans-serif; }
          .ember-application { display: flex; width: 100%; height: 100%; }
          .sidebar { width: 260px; height: 100%; background: #1e1e24; }
          .nav-main { list-style: none; padding: 0; margin: 0; }
          .navlink-budget { height: 40px; }
          .ynab-u.content { flex: 1; height: 100%; position: relative; }
          .native-budget-view { width: 100%; height: 100%; background: #f4f5f7; }
        </style>
      </head>
      <body>
        <div class="ember-application">
          <div class="sidebar">
            <ul class="nav-main">
              <li class="navlink navlink-budget"><a href="/12345678-1234-1234-1234-123456789abc/budget/202608">Budget</a></li>
            </ul>
          </div>
          <div class="ynab-u content">
            <div class="native-budget-view">Native YNAB Content</div>
          </div>
        </div>
      </body>
    </html>
  `;

  await page.setContent(htmlHarness);

  // Setup performance observer and metrics collection
  await page.evaluate(() => {
    window.__AP_TIMINGS__ = {
      longTasks: [],
      marks: {},
      measures: {},
      dbRefreshRuns: 0,
      logs: []
    };

    try {
      const longTaskObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__AP_TIMINGS__.longTasks.push({
            name: entry.name,
            startTime: Math.round(entry.startTime),
            duration: Math.round(entry.duration)
          });
        }
      });
      longTaskObserver.observe({ entryTypes: ['longtask'] });
    } catch (e) {
      console.warn('LongTask observer not supported');
    }

    window.addEventListener('ynab-db-mutated', () => {
      window.__AP_TIMINGS__.dbRefreshRuns++;
    });
  });

  // Inject content CSS and Content Script
  console.log('📦 Injecting content styles and extension bundle...');
  await page.addStyleTag({ content: contentCss });
  await page.evaluate((scriptSrc) => {
    const s = document.createElement('script');
    s.textContent = scriptSrc;
    document.body.appendChild(s);
  }, contentJs);

  await page.waitForTimeout(500);

  // Check that extension mounted
  const isContainerInjected = await page.evaluate(async () => {
    const container = document.getElementById('ynab-advanced-plan-container');
    const root = document.querySelector('.ynab-advanced-plan-root');
    return !!(container && root);
  });

  console.log(`✅ Extension container & Svelte 5 root mounted: ${isContainerInjected}`);

  // Activate the view to simulate user opening Advanced Plan
  await page.evaluate(() => {
    const navLink = document.getElementById('ynab-advanced-plan-nav');
    if (navLink) {
      navLink.click();
    }
  });

  await page.waitForTimeout(300);

  console.log('⏱️ Ingesting realistic budget dataset (80 categories, 10 groups, 36 months = 2,880 budgets, 3,000 txs)...');

  const benchmarkResult = await page.evaluate(async () => {
    const startOverall = performance.now();

    // 1. Generate realistic data
    const groups = [];
    const categories = [];
    const mcbs = [];
    const mcbcs = [];
    const transactions = [];
    const subtransactions = [];
    const scheduledTransactions = [];
    const scheduledSubtransactions = [];
    const monthlyBudgets = [];
    const monthlyBudgetCalculations = [];

    const months = [];
    for (let y = 2024; y <= 2026; y++) {
      for (let m = 1; m <= 12; m++) {
        months.push(`${y}-${String(m).padStart(2, '0')}-01`);
      }
    }

    for (let g = 1; g <= 10; g++) {
      const gId = `group-${g}`;
      groups.push({
        id: gId,
        name: `Category Group ${g}`,
        is_hidden: false,
        sortable_index: g * 1000
      });

      for (let c = 1; c <= 8; c++) {
        const cId = `cat-${g}-${c}`;
        categories.push({
          id: cId,
          entities_master_category_id: gId,
          name: `Category ${g}.${c}`,
          is_hidden: false,
          goal_type: c % 2 === 0 ? 'NEED' : 'TB',
          goal_target_amount: 500000,
          goal_cadence: 1,
          sortable_index: c * 100
        });

        for (const month of months) {
          const mcbId = `mcb/${month}/${cId}`;
          mcbs.push({
            id: mcbId,
            budgeted: 450000,
            goal_snoozed_at: null
          });

          const mcbcId = `mcbc/${month}/${cId}`;
          mcbcs.push({
            id: mcbcId,
            activity: -380000,
            balance: 70000,
            cash_outflows: -380000,
            credit_outflows: 0
          });
        }
      }
    }

    for (let t = 1; t <= 3000; t++) {
      const cat = categories[t % categories.length];
      const month = months[t % months.length];
      transactions.push({
        id: `tx-${t}`,
        entities_subcategory_id: cat.id,
        date: month,
        amount: -50000,
        memo: `Transaction memo ${t}`,
        source: 'matched_import'
      });
    }

    for (let st = 1; st <= 500; st++) {
      const cat = categories[st % categories.length];
      subtransactions.push({
        id: `subtx-${st}`,
        entities_transaction_id: `tx-${(st % 100) + 1}`,
        entities_subcategory_id: cat.id,
        amount: -25000,
        memo: `Subtx memo ${st}`
      });
    }

    for (const month of months) {
      monthlyBudgets.push({
        id: `mb/${month}`,
        month: month,
        income: 5000000,
        to_be_budgeted: 1200000
      });
      monthlyBudgetCalculations.push({
        id: `mbc/${month}`,
        available_to_budget: 1200000,
        budgeted: 3600000,
        cash_outflows: -3000000,
        balance: 600000
      });
    }

    const payload = {
      syncType: 'bootstrap',
      budgetId: 'test-budget-123',
      budgetVersionId: 'test-budget-123',
      masterCategories: groups,
      subcategories: categories,
      mcbs,
      mcbcs,
      monthlyBudgets,
      monthlyBudgetCalculations,
      transactions,
      subtransactions,
      scheduledTransactions,
      scheduledSubtransactions,
      serverKnowledge: 1000
    };

    // 2. Measure Dexie Ingest Time via Bridge PostMessage
    const startIngest = performance.now();
    
    window.postMessage({
      namespace: 'YNAB_EXT_DELTA_SYNC',
      type: 'BUDGET_DATA_RESPONSE',
      payload: payload
    }, '*');

    // Poll until DB has loaded categories and monthly budgets
    let isDbReady = false;
    for (let i = 0; i < 100; i++) {
      if (window.budgetRepository && window.budgetRepository.categories.length === 80 && window.budgetRepository.monthlyBudgets.length > 0) {
        isDbReady = true;
        break;
      }
      await new Promise(r => setTimeout(r, 20));
    }
    const endIngest = performance.now();

    // 3. Measure standalone refreshAllFromDB execution
    const startRefresh = performance.now();
    await window.budgetRepository.refreshAllFromDB();
    const endRefresh = performance.now();

    // 4. Measure Svelte reactive derivation & render latency
    const startRender = performance.now();
    await new Promise(r => requestAnimationFrame(r));
    await new Promise(r => setTimeout(r, 50));
    const endRender = performance.now();

    // Collect DOM metrics
    const renderedTableRows = document.querySelectorAll('tr').length;
    const renderedCells = document.querySelectorAll('td').length;

    return {
      payloadCounts: {
        groups: groups.length,
        categories: categories.length,
        monthlyBudgets: mcbs.length,
        transactions: transactions.length,
        subtransactions: subtransactions.length
      },
      timings: {
        ingestTotalMs: Math.round(endIngest - startIngest),
        dbRefreshMs: Math.round(endRefresh - startRefresh),
        framePaintMs: Math.round(endRender - startRender),
        totalLoadMs: Math.round(performance.now() - startOverall)
      },
      renderedTableRows,
      renderedCells,
      dbRefreshRuns: window.__AP_TIMINGS__.dbRefreshRuns,
      longTasks: window.__AP_TIMINGS__.longTasks
    };
  });

  await page.waitForTimeout(1000);
  await context.close();

  // Print Report
  console.log('\n======================================================');
  console.log('📊 ADVANCED PLAN FOR YNAB — INITIAL LOAD PROFILING BENCHMARK');
  console.log('======================================================');
  console.log(`📦 Dataset: ${benchmarkResult.payloadCounts.categories} Categories in ${benchmarkResult.payloadCounts.groups} Groups | ${benchmarkResult.payloadCounts.monthlyBudgets} Monthly Budgets | ${benchmarkResult.payloadCounts.transactions} Transactions | ${benchmarkResult.payloadCounts.subtransactions} Subtxs`);
  console.log(`🖼️ Rendered DOM: ${benchmarkResult.renderedTableRows} rows, ${benchmarkResult.renderedCells} table cells`);
  console.log(`⏱️ Ingest & DB Commit (ingestCatalogData): ${benchmarkResult.timings.ingestTotalMs} ms`);
  console.log(`⏱️ State Hydration (refreshAllFromDB):     ${benchmarkResult.timings.dbRefreshMs} ms`);
  console.log(`⏱️ Layout & Paint (requestAnimationFrame):  ${benchmarkResult.timings.framePaintMs} ms`);
  console.log(`⏱️ Total Pipeline Duration:                 ${benchmarkResult.timings.totalLoadMs} ms`);
  console.log(`🔄 DB Mutation Events Fired:                ${benchmarkResult.dbRefreshRuns}`);

  console.log('\n--- Long Tasks Observed (> 50ms JS Blocks) ---');
  if (benchmarkResult.longTasks.length === 0) {
    console.log('🎉 Zero Long Tasks detected!');
  } else {
    console.table(benchmarkResult.longTasks);
  }

  // Save to results
  const resultsDir = path.resolve(__dirname, '../results');
  if (!fs.existsSync(resultsDir)) fs.mkdirSync(resultsDir, { recursive: true });
  fs.writeFileSync(path.join(resultsDir, 'latest-profile.json'), JSON.stringify(benchmarkResult, null, 2));
  console.log(`\n💾 Saved profile result to: ${path.join(resultsDir, 'latest-profile.json')}\n`);
}

runBenchmark().catch(err => {
  console.error('❌ Benchmark error:', err);
  process.exit(1);
});
