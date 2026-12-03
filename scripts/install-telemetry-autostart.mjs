import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const COLLECTOR_SCRIPT = path.join(REPO_ROOT, 'scripts', 'telemetry-collector.mjs');
const TELEMETRY_FILE = path.join(REPO_ROOT, '.telemetry', 'events.jsonl');
const PORT = Number(process.env.TELEMETRY_PORT || 47321);
const HEALTH_URL = `http://127.0.0.1:${PORT}/health`;

function getStartupVbsPath() {
	const appData = process.env.APPDATA;
	if (!appData) {
		throw new Error('APPDATA environment variable is not set.');
	}
	return path.join(
		appData,
		'Microsoft',
		'Windows',
		'Start Menu',
		'Programs',
		'Startup',
		'advanced-plan-telemetry.vbs'
	);
}

async function checkHealth() {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 1500);
	try {
		const res = await fetch(HEALTH_URL, { signal: controller.signal });
		if (!res.ok) return null;
		return await res.json();
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}

function getFileStats() {
	if (!fs.existsSync(TELEMETRY_FILE)) {
		return { exists: false, lines: 0, mtime: null };
	}
	const stat = fs.statSync(TELEMETRY_FILE);
	const raw = fs.readFileSync(TELEMETRY_FILE, 'utf8');
	const lines = raw ? raw.split(/\r?\n/).filter(Boolean).length : 0;
	return { exists: true, lines, mtime: stat.mtime.toISOString() };
}

function buildVbsContent() {
	const nodeExe = process.execPath.replace(/"/g, '""');
	const scriptPath = COLLECTOR_SCRIPT.replace(/"/g, '""');
	return [
		'Set WshShell = CreateObject("WScript.Shell")',
		`WshShell.Run """${nodeExe}"" ""${scriptPath}""", 0, False`
	].join('\r\n');
}

async function main() {
	const args = new Set(process.argv.slice(2));
	const vbsPath = getStartupVbsPath();

	if (args.has('--status')) {
		const vbsExists = fs.existsSync(vbsPath);
		const health = await checkHealth();
		const fileStats = getFileStats();
		console.log('Advanced Plan Telemetry Collector Status');
		console.log(`- Startup launcher : ${vbsExists ? 'INSTALLED' : 'NOT INSTALLED'} (${vbsPath})`);
		console.log(
			`- Collector health : ${health ? `RUNNING (pid=${health.pid}, uptime=${health.uptimeSec}s, events=${health.totalEvents})` : `OFFLINE (${HEALTH_URL})`}`
		);
		console.log(
			`- Log file         : ${fileStats.exists ? `${TELEMETRY_FILE} (${fileStats.lines} lines, mtime=${fileStats.mtime})` : `${TELEMETRY_FILE} (not created yet)`}`
		);
		process.exit(0);
	}

	if (args.has('--remove')) {
		if (fs.existsSync(vbsPath)) {
			fs.unlinkSync(vbsPath);
			console.log(`Removed startup launcher: ${vbsPath}`);
		} else {
			console.log(`Startup launcher not found: ${vbsPath}`);
		}
		process.exit(0);
	}

	fs.mkdirSync(path.dirname(vbsPath), { recursive: true });
	fs.writeFileSync(vbsPath, `${buildVbsContent()}\r\n`, 'utf8');
	console.log(`Installed Windows startup launcher: ${vbsPath}`);

	let health = await checkHealth();
	if (!health) {
		const child = spawn(process.execPath, [COLLECTOR_SCRIPT], {
			cwd: REPO_ROOT,
			detached: true,
			windowsHide: true,
			stdio: 'ignore'
		});
		child.unref();

		for (let i = 0; i < 10; i++) {
			await new Promise((r) => setTimeout(r, 250));
			health = await checkHealth();
			if (health) break;
		}
	}

	if (health) {
		console.log(
			`Collector is RUNNING on ${HEALTH_URL} (pid=${health.pid}, totalEvents=${health.totalEvents}).`
		);
	} else {
		console.error(`Failed to verify collector health at ${HEALTH_URL}.`);
		process.exit(1);
	}
}

main().catch((err) => {
	console.error(err instanceof Error ? err.message : String(err));
	process.exit(1);
});
