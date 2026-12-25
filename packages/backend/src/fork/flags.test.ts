/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { FORK_FLAG_DEFINITIONS, forkFlags, loadForkFlags } from './flags.js';

describe('fork flags', () => {
	test('既定値はすべて OFF', () => {
		const flags = loadForkFlags({});
		for (const name of Object.keys(FORK_FLAG_DEFINITIONS)) {
			expect(flags[name as keyof typeof flags]).toBe(false);
		}
	});

	test('MISSKEY_FORK_* 以外の環境変数は無視する', () => {
		expect(() => loadForkFlags({ MISSKEY_FOO: '1', PATH: '/bin' })).not.toThrow();
	});

	test('未知の MISSKEY_FORK_* は起動エラー', () => {
		expect(() => loadForkFlags({ MISSKEY_FORK_UNKNOWN: '1' })).toThrow(/Unknown fork flag/);
	});

	test('定義済みフラグは環境変数で切り替えられる', () => {
		for (const [name, def] of Object.entries(FORK_FLAG_DEFINITIONS)) {
			expect(loadForkFlags({ [def.env]: 'true' })[name as keyof typeof FORK_FLAG_DEFINITIONS]).toBe(true);
			expect(loadForkFlags({ [def.env]: '1' })[name as keyof typeof FORK_FLAG_DEFINITIONS]).toBe(true);
			expect(loadForkFlags({ [def.env]: 'off' })[name as keyof typeof FORK_FLAG_DEFINITIONS]).toBe(false);
			expect(loadForkFlags({ [def.env]: 'false' })[name as keyof typeof FORK_FLAG_DEFINITIONS]).toBe(false);
			expect(() => loadForkFlags({ [def.env]: 'maybe' })).toThrow(/Invalid value/);
		}
	});

	test('エクスポートされた forkFlags は全 OFF', () => {
		expect(Object.values(forkFlags).every(value => value === false)).toBe(true);
	});
});
