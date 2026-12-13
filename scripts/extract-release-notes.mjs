#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function escapeRegExp(value) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractReleaseNotes(versionInput, changelogPath) {
	const version = versionInput.replace(/^v/, '').trim();
	if (!version) {
		throw new Error('Version argument must not be empty.');
	}

	const raw = fs.readFileSync(changelogPath, 'utf-8');
	const lines = raw.replace(/\r\n?/g, '\n').split('\n');

	const headingRe = new RegExp(`^## \\[${escapeRegExp(version)}\\](?:\\s|$)`);
	const nextHeadingRe = /^## \[/;

	let startIndex = -1;
	for (let i = 0; i < lines.length; i += 1) {
		if (headingRe.test(lines[i])) {
			startIndex = i + 1;
			break;
		}
	}

	if (startIndex === -1) {
		return null;
	}

	const collected = [];
	for (let i = startIndex; i < lines.length; i += 1) {
		if (nextHeadingRe.test(lines[i])) {
			break;
		}
		collected.push(lines[i]);
	}

	while (collected.length > 0 && collected[0].trim() === '') {
		collected.shift();
	}

	while (
		collected.length > 0 &&
		(collected[collected.length - 1].trim() === '' ||
			/^---\s*$/.test(collected[collected.length - 1]))
	) {
		collected.pop();
	}

	if (collected.length === 0) {
		return null;
	}

	return collected.join('\n') + '\n';
}

function main() {
	const [tagOrVersion, customChangelogPath] = process.argv.slice(2);
	if (!tagOrVersion) {
		console.error(
			'Usage: node scripts/extract-release-notes.mjs <tag-or-version> [changelog-path]'
		);
		process.exit(1);
	}

	const changelogPath = customChangelogPath
		? path.resolve(customChangelogPath)
		: path.resolve(__dirname, '..', 'CHANGELOG.md');

	if (!fs.existsSync(changelogPath)) {
		console.error(`Changelog file not found: ${changelogPath}`);
		process.exit(1);
	}

	const notes = extractReleaseNotes(tagOrVersion, changelogPath);
	if (!notes) {
		console.error(`No release notes found for "${tagOrVersion}" in ${changelogPath}`);
		process.exit(1);
	}

	process.stdout.write(notes);
}

main();
