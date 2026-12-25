/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	FEATURE_UPSTREAM_FILES,
	FORK_AREA_PREFIXES,
	GENERATED_PREFIXES,
	INFRA_FILES,
	INFRA_PREFIXES,
	LEDGER_FILES,
	MIGRATION_PREFIX,
} from './config.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export function git(args) {
	return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

/** パスを区分名に分類する。順序に意味がある（先に一致したものを採用）。 */
export function classifyPath(path) {
	if (FORK_AREA_PREFIXES.some(prefix => path.startsWith(prefix))) return 'fork-area';
	if (LEDGER_FILES.has(path)) return 'ledger';
	if (INFRA_FILES.has(path) || INFRA_PREFIXES.some(prefix => path.startsWith(prefix))) return 'infra';
	if (GENERATED_PREFIXES.some(prefix => path.startsWith(prefix))) return 'generated';
	if (path.startsWith(MIGRATION_PREFIX)) return 'migration';
	if (FEATURE_UPSTREAM_FILES.has(path)) return 'feature-upstream';
	if (path === 'package.json' || path.endsWith('/package.json')) return 'version-file';
	return 'forbidden';
}

export function forkMdPath() {
	return resolve(ROOT, 'FORK.md');
}

export function readForkMd() {
	return readFileSync(forkMdPath(), 'utf8');
}

const BASE_TAG_RE = /^- 土台タグ: `([^`]+)`[ \t]*$/m;
const BASE_SHA_RE = /^- 土台SHA: `([0-9a-f]{40})`[ \t]*$/m;

export function readBaseRef(doc = readForkMd()) {
	const tag = BASE_TAG_RE.exec(doc)?.[1];
	const sha = BASE_SHA_RE.exec(doc)?.[1];
	if (tag == null || sha == null) {
		throw new Error('FORK.md に「- 土台タグ: `...`」「- 土台SHA: `...`」の記載がありません');
	}
	return { tag, sha };
}

const FLAG_LINE_RE = /^\t([a-z][a-z0-9_]*): \{ env: '(MISSKEY_FORK_[A-Z0-9_]+)', description: '([^']*)' \},$/;

/** flags.ts の FORK_FLAG_DEFINITIONS を読む。形式が崩れていたら例外にする。 */
export function parseFlagDefinitions() {
	const source = readFileSync(resolve(ROOT, 'packages/backend/src/fork/flags.ts'), 'utf8');
	const declaration = 'export const FORK_FLAG_DEFINITIONS = {';
	const start = source.indexOf(declaration);
	const bodyStart = source.indexOf('{', start);
	const end = source.indexOf('} as const satisfies', bodyStart);
	if (start < 0 || bodyStart < 0 || end < 0) {
		throw new Error('flags.ts に FORK_FLAG_DEFINITIONS が見つかりません');
	}
	const body = source.slice(bodyStart + 1, end);
	const defs = [];
	const seenEnv = new Set();
	for (const line of body.split('\n')) {
		const trimmed = line.trim();
		if (trimmed === '' || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('*/')) continue;
		const m = FLAG_LINE_RE.exec(line);
		if (m == null) {
			throw new Error(`flags.ts のフラグ定義が 1 行形式ではありません: ${line}`);
		}
		const [, name, env, description] = m;
		if (env !== `MISSKEY_FORK_${name.toUpperCase()}`) {
			throw new Error(`flags.ts: フラグ ${name} の環境変数は MISSKEY_FORK_${name.toUpperCase()} にしてください（現在: ${env}）`);
		}
		if (seenEnv.has(env)) {
			throw new Error(`flags.ts: 環境変数 ${env} が重複しています`);
		}
		seenEnv.add(env);
		defs.push({ name, env, description });
	}
	return defs;
}

export function loadFeatures() {
	const path = resolve(ROOT, 'docs/fork/features.json');
	let data;
	try {
		data = JSON.parse(readFileSync(path, 'utf8'));
	} catch (error) {
		throw new Error(`docs/fork/features.json を読めません: ${error.message}`);
	}
	if (data === null || typeof data !== 'object' || !Array.isArray(data.features)) {
		throw new Error('docs/fork/features.json: "features" 配列がありません');
	}
	return data.features;
}

function parseTrailers(message) {
	const trailers = [];
	for (const m of message.matchAll(/^(Fork-Feature|Fork-Infra|Fork-Release):[ \t]+(.+?)[ \t]*$/gm)) {
		trailers.push({ name: m[1], value: m[2] });
	}
	return trailers;
}

function changedFiles(sha) {
	const out = git(['diff-tree', '--no-commit-id', '--name-status', '-r', '--no-renames', sha]);
	return out
		.split('\n')
		.filter(Boolean)
		.map(line => {
			const [status, ...rest] = line.split('\t');
			return { status, path: rest.join('\t') };
		});
}

/** `baseSha..HEAD` のコミットを古い順に返す。 */
export function collectCommits(baseSha) {
	const raw = git(['log', '--reverse', '--format=%x1e%H%x1f%P%x1f%B', `${baseSha}..HEAD`]);
	const commits = [];
	for (const record of raw.split('\x1e')) {
		if (record === '') continue;
		const first = record.indexOf('\x1f');
		const second = record.indexOf('\x1f', first + 1);
		const sha = record.slice(0, first);
		const parents = record.slice(first + 1, second).split(' ').filter(Boolean);
		const message = record.slice(second + 1);
		commits.push({
			sha,
			parents,
			message,
			trailers: parseTrailers(message),
			changed: changedFiles(sha),
		});
	}
	return commits;
}

/** 機能 ID → その機能のコミットが変更した本家側ファイル（許可リスト + migration） */
export function collectFeatureFiles(features, commits) {
	const map = new Map(features.map(f => [f.id, new Set()]));
	for (const commit of commits) {
		const ids = commit.trailers.filter(t => t.name === 'Fork-Feature').map(t => t.value);
		const upstream = commit.changed.filter(({ path }) => {
			const cls = classifyPath(path);
			return cls === 'feature-upstream' || cls === 'migration';
		});
		for (const id of ids) {
			const files = map.get(id);
			if (files == null) continue;
			for (const { path } of upstream) files.add(path);
		}
	}
	return map;
}

const FEDERATION_LABELS = {
	none: 'なし',
	receive: '受信のみ',
	send: '送信あり',
};

function escapeCell(value) {
	return String(value).replaceAll('|', '\\|');
}

function codeList(paths) {
	if (paths.length === 0) return 'なし';
	return paths.map(path => `\`${path}\``).join('<br>');
}

/** FORK.md の自動生成ブロックの中身を作る。 */
export function renderBlocks({ features, flags, commits }) {
	const featureFiles = collectFeatureFiles(features, commits);

	const flagLines = flags.length === 0
		? ['（フラグなし。`packages/backend/src/fork/flags.ts` に追加するとここに反映される）']
		: [
			'| フラグ | 環境変数 | 既定 | 説明 |',
			'|---|---|---|---|',
			...flags.map(f => `| \`${f.name}\` | \`${f.env}\` | OFF | ${escapeCell(f.description)} |`),
		];

	const featureLines = features.length === 0
		? ['（機能なし。`docs/fork/features.json` に追加するとここに反映される）']
		: [
			'| ID | 名前 | フラグ | スコープ | 状態 | 連合への露出 | 変更した本家ファイル | migration | 削除・還元条件 |',
			'|---|---|---|---|---|---|---|---|---|',
			...features.map(f => {
				const files = [...(featureFiles.get(f.id) ?? [])].sort();
				const upstream = files.filter(path => !path.startsWith(MIGRATION_PREFIX));
				const migrations = files.filter(path => path.startsWith(MIGRATION_PREFIX)).map(path => path.slice(MIGRATION_PREFIX.length));
				const flagCell = f.flags.length === 0 ? 'なし' : f.flags.map(name => `\`${name}\``).join(', ');
				return `| \`${f.id}\` | ${escapeCell(f.title)} | ${flagCell} | ${escapeCell(f.scope)} | ${f.status} | ${FEDERATION_LABELS[f.federation] ?? f.federation} | ${codeList(upstream)} | ${codeList(migrations)} | ${escapeCell(f.removal)} |`;
			}),
		];

	const owners = new Map();
	for (const [id, files] of featureFiles) {
		for (const path of files) {
			if (!owners.has(path)) owners.set(path, new Set());
			owners.get(path).add(id);
		}
	}
	const upstreamLines = owners.size === 0
		? ['（なし）']
		: [...owners.keys()].sort().map(path => {
			const ids = [...owners.get(path)].sort().map(id => `\`${id}\``).join(', ');
			return `- \`${path}\`（機能: ${ids}）`;
		});

	return {
		features: featureLines.join('\n'),
		flags: flagLines.join('\n'),
		'upstream-files': upstreamLines.join('\n'),
	};
}

function markers(name) {
	return { start: `<!-- fork:${name}:start -->`, end: `<!-- fork:${name}:end -->` };
}

export function readBlock(doc, name) {
	const { start, end } = markers(name);
	const startAt = doc.indexOf(start);
	const endAt = doc.indexOf(end, startAt + 1);
	if (startAt < 0 || endAt < 0) throw new Error(`FORK.md に ${name} のマーカーがありません`);
	return doc.slice(startAt + start.length, endAt).replace(/^\n/, '').replace(/\n$/, '');
}

export function replaceBlock(doc, name, content) {
	const { start, end } = markers(name);
	const startAt = doc.indexOf(start);
	const endAt = doc.indexOf(end, startAt + 1);
	if (startAt < 0 || endAt < 0) throw new Error(`FORK.md に ${name} のマーカーがありません`);
	return doc.slice(0, startAt + start.length) + '\n' + content + '\n' + doc.slice(endAt);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const write = process.argv.includes('--write');
	const base = readBaseRef();
	const flags = parseFlagDefinitions();
	const features = loadFeatures();
	const commits = collectCommits(base.sha);
	const blocks = renderBlocks({ features, flags, commits });
	const doc = readForkMd();

	if (write) {
		let next = doc;
		for (const [name, content] of Object.entries(blocks)) next = replaceBlock(next, name, content);
		if (next === doc) {
			console.log('FORK.md に変更はありません');
		} else {
			writeFileSync(forkMdPath(), next);
			console.log('FORK.md を更新しました');
		}
	} else {
		let ok = true;
		for (const [name, content] of Object.entries(blocks)) {
			if (readBlock(doc, name) !== content) {
				ok = false;
				console.error(`FORK.md の ${name} ブロックが最新ではありません`);
			}
		}
		if (!ok) {
			console.error('`node scripts/fork/ledger.mjs --write` で更新してください');
			process.exitCode = 1;
		} else {
			console.log('FORK.md は最新です');
		}
	}
}
