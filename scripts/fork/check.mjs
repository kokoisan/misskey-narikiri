/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { basename } from 'node:path';
import { MIGRATION_PREFIX } from './config.mjs';
import {
	classifyPath,
	collectCommits,
	git,
	loadFeatures,
	parseFlagDefinitions,
	readBaseRef,
	readBlock,
	readForkMd,
	renderBlocks,
} from './ledger.mjs';

const ID_RE = /^[a-z][a-z0-9-]*$/;
const STATUSES = new Set(['experimental', 'stable', 'deprecated']);
const FEDERATIONS = new Set(['none', 'receive', 'send']);
const MIGRATION_FILE_RE = /^(\d{13})-[A-Za-z0-9_]+\.js$/;

/** リリースコミットで package.json の version だけが変わっているか（他の差分は不可） */
function isVersionOnlyChange(sha, path) {
	let before;
	try {
		before = git(['show', `${sha}^:${path}`]);
	} catch {
		return false;
	}
	const after = git(['show', `${sha}:${path}`]);
	const normalize = raw => raw.replace(/^([ \t]*"version":[ \t]*)"[^"]*"/m, '$1""');
	return normalize(before) === normalize(after);
}

function maxMigrationTimestamp(baseSha) {
	const ownFiles = git(['ls-tree', '-r', '--name-only', baseSha, MIGRATION_PREFIX])
		.split('\n')
		.filter(Boolean)
		.map(path => basename(path));
	let max = 0;
	for (const name of ownFiles) {
		const ts = Number(/^(\d+)-/.exec(name)?.[1] ?? 0);
		if (ts > max) max = ts;
	}
	return max;
}

function validateFeatureMetadata(features, flags) {
	const errors = [];
	const flagNames = new Set(flags.map(f => f.name));
	const featureIds = new Set();
	const flagOwners = new Map();

	for (const [i, f] of features.entries()) {
		const where = `docs/fork/features.json features[${i}]`;
		if (f === null || typeof f !== 'object' || Array.isArray(f)) {
			errors.push(`${where}: オブジェクトではありません`);
			continue;
		}
		if (typeof f.id !== 'string' || !ID_RE.test(f.id)) {
			errors.push(`${where}: id は小文字英数字と - で指定してください`);
		} else if (featureIds.has(f.id)) {
			errors.push(`${where}: id \`${f.id}\` が重複しています`);
		} else {
			featureIds.add(f.id);
		}
		for (const key of ['title', 'scope', 'removal']) {
			if (typeof f[key] !== 'string' || f[key].trim() === '') errors.push(`${where}: ${key} が必要です`);
		}
		if (!STATUSES.has(f.status)) errors.push(`${where}: status は ${[...STATUSES].join(' / ')} のいずれか`);
		if (!FEDERATIONS.has(f.federation)) errors.push(`${where}: federation は ${[...FEDERATIONS].join(' / ')} のいずれか`);
		if (!Array.isArray(f.flags) || f.flags.some(flag => typeof flag !== 'string')) {
			errors.push(`${where}: flags は文字列の配列`);
			continue;
		}
		for (const flag of f.flags) {
			if (!flagNames.has(flag)) errors.push(`${where}: フラグ \`${flag}\` は flags.ts にありません`);
			if (flagOwners.has(flag)) {
				errors.push(`${where}: フラグ \`${flag}\` は \`${flagOwners.get(flag)}\` と \`${f.id}\` の両方から参照されています`);
			} else {
				flagOwners.set(flag, f.id);
			}
		}
	}
	for (const flag of flagNames) {
		if (!flagOwners.has(flag)) errors.push(`フラグ \`${flag}\` が docs/fork/features.json のどの機能からも参照されていません`);
	}
	return { errors, featureIds };
}

function validateCommits(commits, featureIds, maxMigrationTs) {
	const errors = [];
	const featureCommits = new Map();

	for (const commit of commits) {
		const short = commit.sha.slice(0, 10);
		if (commit.parents.length !== 1) {
			errors.push(`${short}: マージコミットは禁止です（rebase で線形にしてください）`);
			continue;
		}
		const featureTrailers = commit.trailers.filter(t => t.name === 'Fork-Feature');
		const infraTrailers = commit.trailers.filter(t => t.name === 'Fork-Infra');
		const releaseTrailers = commit.trailers.filter(t => t.name === 'Fork-Release');
		const kinds = [featureTrailers.length > 0, infraTrailers.length > 0, releaseTrailers.length > 0].filter(Boolean).length;
		const kind = featureTrailers.length > 0 ? 'feature' : infraTrailers.length > 0 ? 'infra' : releaseTrailers.length > 0 ? 'release' : null;

		if (kind == null) {
			errors.push(`${short}: trailer（Fork-Feature / Fork-Infra / Fork-Release）がありません`);
			continue;
		}
		if (kinds > 1) {
			errors.push(`${short}: trailer は 1 コミットに 1 種類だけにしてください`);
			continue;
		}
		if (commit.changed.length === 0) {
			errors.push(`${short}: 変更ファイルがありません`);
			continue;
		}

		let versionFiles = 0;
		for (const { path, status } of commit.changed) {
			const cls = classifyPath(path);

			if (kind === 'feature') {
				if (!['fork-area', 'feature-upstream', 'migration', 'ledger'].includes(cls)) {
					errors.push(`${short}: 機能コミットで \`${path}\` は変更できません（区分: ${cls}）`);
					continue;
				}
				if (cls === 'migration') {
					if (status !== 'A') {
						errors.push(`${short}: migration は新規追加のみです: \`${path}\`（${status}）`);
						continue;
					}
					const m = MIGRATION_FILE_RE.exec(basename(path));
					if (m == null) {
						errors.push(`${short}: migration のファイル名が不正です（<13桁タイムスタンプ>-<英数>.js）: \`${path}\``);
						continue;
					}
					if (Number(m[1]) <= maxMigrationTs) {
						errors.push(`${short}: migration のタイムスタンプが土台の最新（${maxMigrationTs}）より新しくありません: \`${path}\``);
					}
				}
			} else if (kind === 'infra') {
				if (!['fork-area', 'infra', 'ledger'].includes(cls)) {
					errors.push(`${short}: 基盤コミットで \`${path}\` は変更できません（区分: ${cls}）`);
				}
			} else {
				if (cls === 'version-file') {
					versionFiles++;
					if (!isVersionOnlyChange(commit.sha, path)) {
						errors.push(`${short}: リリースコミットの \`${path}\` は version 以外も変更されています`);
					}
				} else if (cls !== 'ledger') {
					errors.push(`${short}: リリースコミットで \`${path}\` は変更できません（区分: ${cls}）`);
				}
			}
		}

		if (kind === 'feature') {
			for (const t of featureTrailers) {
				const id = t.value;
				if (!ID_RE.test(id)) {
					errors.push(`${short}: Fork-Feature の ID が不正です: \`${id}\``);
				} else if (!featureIds.has(id)) {
					errors.push(`${short}: 機能 \`${id}\` が docs/fork/features.json にありません`);
				} else {
					featureCommits.set(id, (featureCommits.get(id) ?? 0) + 1);
				}
			}
		}
		if (kind === 'release' && versionFiles === 0) {
			errors.push(`${short}: リリースコミットに package.json の version 変更がありません`);
		}
	}

	for (const id of featureIds) {
		if (!featureCommits.has(id)) errors.push(`機能 \`${id}\` に Fork-Feature コミットがありません`);
	}
	return errors;
}

function main() {
	const errors = [];
	const base = readBaseRef();

	try {
		git(['cat-file', '-e', `${base.sha}^{commit}`]);
	} catch {
		console.error(`✗ 土台SHA ${base.sha} がリポジトリにありません（fetch-depth を確認）`);
		process.exitCode = 1;
		return;
	}
	try {
		const tagSha = git(['rev-parse', '--verify', `refs/tags/${base.tag}^{commit}`]).trim();
		if (tagSha !== base.sha) {
			errors.push(`FORK.md の土台タグ ${base.tag} は ${tagSha} を指していますが、土台SHA は ${base.sha} です`);
		}
	} catch {
		// タグが無い環境（CI など）ではスキップする
	}
	try {
		git(['merge-base', '--is-ancestor', base.sha, 'HEAD']);
	} catch {
		console.error(`✗ 土台SHA ${base.sha} が HEAD の祖先ではありません`);
		process.exitCode = 1;
		return;
	}

	const flags = parseFlagDefinitions();
	const features = loadFeatures();
	const commits = collectCommits(base.sha);

	const metadata = validateFeatureMetadata(features, flags);
	errors.push(...metadata.errors);
	errors.push(...validateCommits(commits, metadata.featureIds, maxMigrationTimestamp(base.sha)));

	try {
		const blocks = renderBlocks({ features, flags, commits });
		const doc = readForkMd();
		for (const [name, expected] of Object.entries(blocks)) {
			if (readBlock(doc, name) !== expected) errors.push(`FORK.md の ${name} ブロックが最新ではありません`);
		}
	} catch (error) {
		errors.push(`FORK.md の検証に失敗しました: ${error.message}`);
	}

	if (errors.length > 0) {
		for (const error of errors) console.error(`✗ ${error}`);
		console.error('\n`node scripts/fork/ledger.mjs --write` で FORK.md を更新し、Fork-Feature など適切な trailer を付けてコミットしてください。');
		process.exitCode = 1;
		return;
	}

	console.log(`OK: 土台 ${base.tag} (${base.sha.slice(0, 10)}) から ${commits.length} コミットを検証しました。`);
}

try {
	main();
} catch (error) {
	console.error(`✗ ${error.message}`);
	process.exitCode = 1;
}
