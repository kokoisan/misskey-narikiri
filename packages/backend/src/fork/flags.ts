/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * フォーク独自機能のフラグ定義。
 *
 * ルール:
 * - コード上の既定値は常に OFF。ON にするのは環境変数のみ
 * - フラグの追加・削除はこのファイルだけを変更する
 * - 追加するときは下の 1 行形式に合わせる（台帳検証スクリプトがこの形式を読む）
 *     <name>: { env: 'MISSKEY_FORK_<NAME>', description: '説明' },
 *   - name は小文字英数字と _ のみ（例: foo、sample2、avatar_decoration_federation）
 *   - env は `MISSKEY_FORK_` + name の大文字
 * - 増減したら `node scripts/fork/ledger.mjs --write` で FORK.md を更新する
 * - 未知の MISSKEY_FORK_* 環境変数は起動エラーにする（打ち間違い検知）
 */
export interface ForkFlagDefinition {
	readonly env: `MISSKEY_FORK_${string}`;
	readonly description: string;
}

export const FORK_FLAG_DEFINITIONS = {
	// ここにフラグを追加する（例）
	// sample: { env: 'MISSKEY_FORK_SAMPLE', description: 'サンプル機能' },
	avatar_decoration_federation: { env: 'MISSKEY_FORK_AVATAR_DECORATION_FEDERATION', description: 'リモートユーザーのアバターデコレーションを API ポーリングで取得する' },
} as const satisfies Record<string, ForkFlagDefinition>;

export type ForkFlagName = keyof typeof FORK_FLAG_DEFINITIONS;
export type ForkFlags = Readonly<Record<ForkFlagName, boolean>>;

const TRUE_VALUES = new Set(['1', 'true', 'on', 'yes']);
const FALSE_VALUES = new Set(['0', 'false', 'off', 'no']);

/**
 * 環境変数からフラグを読み込む。
 * 定義にない MISSKEY_FORK_* や解釈できない値は例外にする。
 */
export function loadForkFlags(env: Readonly<Record<string, string | undefined>> = process.env): ForkFlags {
	const definitions: Record<string, ForkFlagDefinition> = FORK_FLAG_DEFINITIONS;
	const namesByEnv = new Map<string, string>();
	for (const [name, def] of Object.entries(definitions)) {
		namesByEnv.set(def.env, name);
	}

	const unknown = Object.keys(env)
		.filter(key => key.startsWith('MISSKEY_FORK_') && !namesByEnv.has(key))
		.sort();
	if (unknown.length > 0) {
		throw new Error(`Unknown fork flag environment variable(s): ${unknown.join(', ')}`);
	}

	const flags: Record<string, boolean> = {};
	for (const [name, def] of Object.entries(definitions)) {
		const raw = env[def.env];
		if (raw === undefined || raw.trim() === '') {
			flags[name] = false;
			continue;
		}
		const value = raw.trim().toLowerCase();
		if (TRUE_VALUES.has(value)) {
			flags[name] = true;
		} else if (FALSE_VALUES.has(value)) {
			flags[name] = false;
		} else {
			throw new Error(`Invalid value for ${def.env}: ${JSON.stringify(raw)} (expected true/false, 1/0, on/off or yes/no)`);
		}
	}
	return Object.freeze(flags) as ForkFlags;
}

/** 起動時に一度だけ評価する。 */
export const forkFlags: ForkFlags = loadForkFlags();
