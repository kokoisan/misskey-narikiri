/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * リモート Misskey の users/show 応答などからアバターデコレーションを取り出す際の検証。
 * 信頼できない JSON をそのまま DB やレスポンスへ通さない。
 */

export const MAX_REMOTE_AVATAR_DECORATIONS = 16;
const MAX_ID_LENGTH = 32;
const MAX_URL_LENGTH = 1024;
const ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

export type SanitizedRemoteAvatarDecoration = {
	id: string;
	url: string;
	angle?: number;
	flipH?: boolean;
	offsetX?: number;
	offsetY?: number;
};

function finiteNumber(value: unknown): number | undefined {
	if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
	return value;
}

function sanitizeItem(raw: unknown): SanitizedRemoteAvatarDecoration | null {
	if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const d = raw as Record<string, unknown>;

	if (typeof d.id !== 'string' || d.id.length === 0 || d.id.length > MAX_ID_LENGTH || !ID_RE.test(d.id)) return null;
	if (typeof d.url !== 'string' || d.url.length === 0 || d.url.length > MAX_URL_LENGTH) return null;

	let parsed: URL;
	try {
		parsed = new URL(d.url);
	} catch {
		return null;
	}
	if (parsed.protocol !== 'https:') return null;
	if (parsed.username !== '' || parsed.password !== '') return null;

	const result: SanitizedRemoteAvatarDecoration = { id: d.id, url: d.url };
	const angle = finiteNumber(d.angle);
	if (angle !== undefined) result.angle = angle;
	if (typeof d.flipH === 'boolean') result.flipH = d.flipH;
	const offsetX = finiteNumber(d.offsetX);
	if (offsetX !== undefined) result.offsetX = offsetX;
	const offsetY = finiteNumber(d.offsetY);
	if (offsetY !== undefined) result.offsetY = offsetY;
	return result;
}

/**
 * users/show 応答から装飾の配列を取り出す。
 * 応答が想定の形でない（avatarDecorations がない等）場合は null を返し、呼び出し側は既存データを保持する。
 * avatarDecorations が配列なら、不正な要素だけ落とした配列を返す（空配列なら装飾なし）。
 */
export function sanitizeRemoteAvatarDecorations(response: unknown): SanitizedRemoteAvatarDecoration[] | null {
	if (response === null || typeof response !== 'object' || Array.isArray(response)) return null;
	const raw = (response as Record<string, unknown>).avatarDecorations;
	if (!Array.isArray(raw)) return null;

	const seen = new Set<string>();
	const result: SanitizedRemoteAvatarDecoration[] = [];
	for (const item of raw) {
		if (result.length >= MAX_REMOTE_AVATAR_DECORATIONS) break;
		const decoration = sanitizeItem(item);
		if (decoration === null) continue;
		if (seen.has(decoration.id)) continue;
		seen.add(decoration.id);
		result.push(decoration);
	}
	return result;
}

/**
 * Misskey の Actor URI（https://host/users/<id>）からユーザー ID を取り出す。
 * 形式が違う場合は null。
 */
export function extractMisskeyUserIdFromUri(uri: string): string | null {
	let url: URL;
	try {
		url = new URL(uri);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
	const match = /^\/users\/([A-Za-z0-9]+)\/?$/.exec(url.pathname);
	return match?.[1] ?? null;
}
