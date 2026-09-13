#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const rootPkgPath = path.join(rootDir, 'package.json');
const appPkgPath = path.join(rootDir, 'app', 'package.json');
const manifestPath = path.join(rootDir, 'extension', 'manifest.json');

const SEMVER_REGEX = /^(\d+)\.(\d+)\.(\d+)$/;

function readJSON(filePath) {
	const content = fs.readFileSync(filePath, 'utf-8');
	return JSON.parse(content);
}

function writeJSON(filePath, data, indent = 2) {
	fs.writeFileSync(filePath, JSON.stringify(data, null, indent) + '\n', 'utf-8');
}

function getCurrentVersions() {
	const rootPkg = fs.existsSync(rootPkgPath) ? readJSON(rootPkgPath) : {};
	const appPkg = fs.existsSync(appPkgPath) ? readJSON(appPkgPath) : {};
	const manifest = fs.existsSync(manifestPath) ? readJSON(manifestPath) : {};

	return {
		root: rootPkg.version || null,
		app: appPkg.version || null,
		manifest: manifest.version || null
	};
}

function computeNextVersion(currentVersion, bumpType) {
	if (SEMVER_REGEX.test(bumpType)) {
		return bumpType;
	}

	const match = currentVersion ? currentVersion.match(SEMVER_REGEX) : ['1.0.0', '1', '0', '0'];
	if (!match) {
		throw new Error(
			`Current version "${currentVersion}" does not conform to SemVer (MAJOR.MINOR.PATCH).`
		);
	}

	let major = parseInt(match[1], 10);
	let minor = parseInt(match[2], 10);
	let patch = parseInt(match[3], 10);

	switch (bumpType) {
		case 'patch':
			patch += 1;
			break;
		case 'minor':
			minor += 1;
			patch = 0;
			break;
		case 'major':
			major += 1;
			minor = 0;
			patch = 0;
			break;
		default:
			throw new Error(
				`Invalid bump type "${bumpType}". Must be "patch", "minor", "major", or an explicit "X.Y.Z" string.`
			);
	}

	return `${major}.${minor}.${patch}`;
}

function printStatus() {
	const versions = getCurrentVersions();
	console.log('\n--- Advanced Plan Version Status ---');
	console.log(`  Root package.json:      ${versions.root || '(not set)'}`);
	console.log(`  App package.json:       ${versions.app || '(not set)'}`);
	console.log(`  Extension manifest.json: ${versions.manifest || '(not set)'}`);

	const inSync =
		versions.manifest &&
		versions.manifest === versions.root &&
		versions.manifest === versions.app;

	if (inSync) {
		console.log(`\n  Status: Synchronized at v${versions.manifest}`);
	} else {
		console.log('\n  Status: [OUT OF SYNC] Versions differ between targets.');
	}

	console.log('\nUsage:');
	console.log('  node scripts/bump-version.mjs <patch|minor|major|X.Y.Z> [--dry-run] [--commit] [--tag]\n');
}

function main() {
	const args = process.argv.slice(2);
	const dryRun = args.includes('--dry-run');
	const shouldCommit = args.includes('--commit');
	const shouldTag = args.includes('--tag');

	const bumpArg = args.find((arg) => !arg.startsWith('--'));

	if (!bumpArg) {
		printStatus();
		process.exit(0);
	}

	const versions = getCurrentVersions();
	const baseVersion = versions.manifest || versions.root || versions.app || '1.0.0';
	const nextVersion = computeNextVersion(baseVersion, bumpArg);

	console.log(`\nBumping version: ${baseVersion} -> ${nextVersion}`);

	if (dryRun) {
		console.log('\n[DRY RUN] Would update:');
		console.log(`  - ${rootPkgPath} -> "version": "${nextVersion}"`);
		console.log(`  - ${appPkgPath} -> "version": "${nextVersion}"`);
		console.log(`  - ${manifestPath} -> "version": "${nextVersion}"`);
		if (shouldCommit) console.log(`  - Would create git commit: chore(release): v${nextVersion}`);
		if (shouldTag) console.log(`  - Would create git tag: v${nextVersion}`);
		return;
	}

	// 1. Update root package.json
	if (fs.existsSync(rootPkgPath)) {
		const rootPkg = readJSON(rootPkgPath);
		rootPkg.version = nextVersion;
		writeJSON(rootPkgPath, rootPkg, 2);
		console.log(`Updated root package.json -> ${nextVersion}`);
	}

	// 2. Update app/package.json
	if (fs.existsSync(appPkgPath)) {
		const appPkg = readJSON(appPkgPath);
		appPkg.version = nextVersion;
		writeJSON(appPkgPath, appPkg, '\t');
		console.log(`Updated app/package.json -> ${nextVersion}`);
	}

	// 3. Update extension/manifest.json
	if (fs.existsSync(manifestPath)) {
		const manifest = readJSON(manifestPath);
		manifest.version = nextVersion;
		writeJSON(manifestPath, manifest, 2);
		console.log(`Updated extension/manifest.json -> ${nextVersion}`);
	}

	console.log(`\nSuccessfully bumped version to v${nextVersion} across all target manifests.`);

	if (shouldCommit) {
		try {
			execSync(`git add "${rootPkgPath}" "${appPkgPath}" "${manifestPath}"`, {
				cwd: rootDir,
				stdio: 'inherit'
			});
			execSync(`git commit -m "chore(release): v${nextVersion}"`, {
				cwd: rootDir,
				stdio: 'inherit'
			});
			console.log(`Created git commit: chore(release): v${nextVersion}`);
		} catch (err) {
			console.error('Failed to create git commit:', err.message);
		}
	}

	if (shouldTag) {
		try {
			execSync(`git tag -a "v${nextVersion}" -m "Release v${nextVersion}"`, {
				cwd: rootDir,
				stdio: 'inherit'
			});
			console.log(`Created git tag: v${nextVersion}`);
		} catch (err) {
			console.error('Failed to create git tag:', err.message);
		}
	}
}

main();
