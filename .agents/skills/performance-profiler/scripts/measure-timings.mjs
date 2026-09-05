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

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

// Ensure cache directory exists
if (!fs.existsSync(tempProfileDir)) {
  fs.mkdirSync(tempProfileDir, { recursive: true });
}

async function runProfiler() {
  console.log('🚀 Launching Chromium with Advanced Plan for YNAB extension...');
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

  // Setup performance observer in the page context before scripts load
  await page.addInitScript(() => {
    window.__AP_METRICS__ = {
      longTasks: [],
      marks: [],
      measures: [],
      bridgeMessages: []
    };

    // Observe Long Tasks (> 50ms JS execution blocks)
    try {
      const longTaskObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__AP_METRICS__.longTasks.push({
            name: entry.name,
            startTime: Math.round(entry.startTime),
            duration: Math.round(entry.duration)
          });
        }
      });
      longTaskObserver.observe({ entryTypes: ['longtask'] });
    } catch {
      // Observer might fail in some test contexts
    }

    // Capture Bridge IPC Timing
    window.addEventListener('message', (e) => {
      if (e.data?.namespace === 'YNAB_EXT_DELTA_SYNC') {
        window.__AP_METRICS__.bridgeMessages.push({
          type: e.data.type,
          receivedAt: Math.round(performance.now())
        });
      }
    });
  });

  const targetUrl = process.env.YNAB_TEST_URL || 'https://app.ynab.com/';
  console.log(`🌐 Navigating to ${targetUrl}...`);

  try {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  } catch (err) {
    console.warn('⚠️ Navigation notice:', err.message);
  }

  // Wait a few seconds to capture initial extension injection & mount lifecycle
  console.log('⏱️ Collecting real-time performance marks (waiting 5 seconds)...');
  await page.waitForTimeout(5000);

  // Extract recorded metrics from the browser
  const metrics = await page.evaluate(() => {
    const rawMarks = performance.getEntriesByType('mark').map((m) => ({ name: m.name, time: Math.round(m.startTime) }));
    const rawMeasures = performance.getEntriesByType('measure').map((m) => ({ name: m.name, duration: Math.round(m.duration) }));

    return {
      navigation: performance.getEntriesByType('navigation')[0]?.toJSON() || {},
      apMetrics: window.__AP_METRICS__ || {},
      marks: rawMarks,
      measures: rawMeasures,
      domElementsCount: document.querySelectorAll('*').length,
      hasRootContainer: !!document.querySelector('#ynab-advanced-plan-container'),
      hasSvelteApp: !!document.querySelector('.ynab-advanced-plan-root')
    };
  });

  await context.close();

  // Format and print Benchmark Report
  console.log('\n======================================================');
  console.log('📊 ADVANCED PLAN FOR YNAB — BROWSER PERFORMANCE REPORT');
  console.log('======================================================');
  console.log(`✅ Root Container Injected (#ynab-advanced-plan-container): ${metrics.hasRootContainer ? 'YES' : 'NO'}`);
  console.log(`✅ Svelte 5 App Mounted (.ynab-advanced-plan-root):        ${metrics.hasSvelteApp ? 'YES' : 'NO'}`);
  console.log(`📄 Total DOM Elements: ${metrics.domElementsCount}`);
  console.log(`⏱️ DOM Content Loaded: ${Math.round(metrics.navigation.domContentLoadedEventEnd || 0)} ms`);
  console.log(`⏱️ Page Load Complete: ${Math.round(metrics.navigation.loadEventEnd || 0)} ms`);

  console.log('\n--- Long Tasks (> 50ms JS Blocks) ---');
  if (metrics.apMetrics.longTasks.length === 0) {
    console.log('🎉 Zero Long Tasks detected during initial load/mount!');
  } else {
    console.table(metrics.apMetrics.longTasks);
  }

  console.log('\n--- Bridge Messages Intercepted ---');
  if (metrics.apMetrics.bridgeMessages.length === 0) {
    console.log('ℹ️ No bridge sync messages observed during sampling window.');
  } else {
    console.table(metrics.apMetrics.bridgeMessages);
  }

  // Save latest profile to disk
  const resultsDir = path.resolve(__dirname, '../results');
  if (!fs.existsSync(resultsDir)) {
    fs.mkdirSync(resultsDir, { recursive: true });
  }
  const resultFile = path.join(resultsDir, 'latest-profile.json');
  fs.writeFileSync(resultFile, JSON.stringify(metrics, null, 2));
  console.log(`\n💾 Saved detailed profile data to: ${resultFile}\n`);
}

runProfiler().catch((err) => {
  console.error('❌ Profiler encountered an error:', err);
  process.exit(1);
});
