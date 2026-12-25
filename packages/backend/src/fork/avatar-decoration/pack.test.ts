/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { buildProxiedDecorationUrl } from './pack.js';

describe('fork avatar decoration pack', () => {
	test('リモート装飾の URL はメディアプロキシ経由にする', () => {
		expect(buildProxiedDecorationUrl('https://proxy.example', 'https://cdn.example.com/a.png'))
			.toBe('https://proxy.example/image.webp?url=https%3A%2F%2Fcdn.example.com%2Fa.png&fallback=1');
	});
});
