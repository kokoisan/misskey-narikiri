/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test } from 'vitest';
import { extractMisskeyUserIdFromUri, MAX_REMOTE_AVATAR_DECORATIONS, sanitizeRemoteAvatarDecorations } from './sanitize.js';

describe('fork avatar decoration sanitize', () => {
	test('正常な装飾を取り出す', () => {
		const result = sanitizeRemoteAvatarDecorations({
			avatarDecorations: [
				{ id: 'abc123', url: 'https://cdn.example.com/deco.png', angle: 0.5, flipH: true, offsetX: -0.1, offsetY: 0.2 },
			],
		});
		expect(result).toEqual([
			{ id: 'abc123', url: 'https://cdn.example.com/deco.png', angle: 0.5, flipH: true, offsetX: -0.1, offsetY: 0.2 },
		]);
	});

	test('avatarDecorations がない・配列でない応答は null（既存データを保持）', () => {
		expect(sanitizeRemoteAvatarDecorations(null)).toBeNull();
		expect(sanitizeRemoteAvatarDecorations({})).toBeNull();
		expect(sanitizeRemoteAvatarDecorations({ avatarDecorations: 'x' })).toBeNull();
		expect(sanitizeRemoteAvatarDecorations({ avatarDecorations: [] })).toEqual([]);
	});

	test('http・資格情報付き・長すぎる URL は拒否する', () => {
		const result = sanitizeRemoteAvatarDecorations({
			avatarDecorations: [
				{ id: 'a1', url: 'http://cdn.example.com/deco.png' },
				{ id: 'a2', url: 'https://user:pass@cdn.example.com/deco.png' },
				{ id: 'a3', url: `https://cdn.example.com/${'a'.repeat(1100)}` },
				{ id: 'a4', url: 'https://cdn.example.com/ok.png' },
			],
		});
		expect(result).toEqual([{ id: 'a4', url: 'https://cdn.example.com/ok.png' }]);
	});

	test('不正な id・数値以外の配置は落とす', () => {
		const result = sanitizeRemoteAvatarDecorations({
			avatarDecorations: [
				{ id: 'bad id', url: 'https://cdn.example.com/a.png' },
				{ id: 'a'.repeat(33), url: 'https://cdn.example.com/a.png' },
				{ id: 'ok', url: 'https://cdn.example.com/b.png', angle: 'x', flipH: 'yes', offsetX: Number.NaN, offsetY: 1 },
			],
		});
		expect(result).toEqual([{ id: 'ok', url: 'https://cdn.example.com/b.png', offsetY: 1 }]);
	});

	test('id の重複は最初の1件だけ、件数は上限で切る', () => {
		const dup = sanitizeRemoteAvatarDecorations({
			avatarDecorations: [
				{ id: 'same', url: 'https://cdn.example.com/1.png' },
				{ id: 'same', url: 'https://cdn.example.com/2.png' },
			],
		});
		expect(dup).toEqual([{ id: 'same', url: 'https://cdn.example.com/1.png' }]);

		const many = sanitizeRemoteAvatarDecorations({
			avatarDecorations: Array.from({ length: 30 }, (_, i) => ({ id: `id${i}`, url: `https://cdn.example.com/${i}.png` })),
		});
		expect(many).toHaveLength(MAX_REMOTE_AVATAR_DECORATIONS);
	});
});

describe('fork avatar decoration actor uri', () => {
	test('Misskey のユーザー URI から ID を取り出す', () => {
		expect(extractMisskeyUserIdFromUri('https://example.com/users/abc123')).toBe('abc123');
		expect(extractMisskeyUserIdFromUri('https://example.com/users/abc123/')).toBe('abc123');
	});

	test('形式が違う URI は null', () => {
		expect(extractMisskeyUserIdFromUri('https://example.com/@alice')).toBeNull();
		expect(extractMisskeyUserIdFromUri('https://example.com/users/abc123/notes/1')).toBeNull();
		expect(extractMisskeyUserIdFromUri('not a uri')).toBeNull();
	});
});
