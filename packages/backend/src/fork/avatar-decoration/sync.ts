/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { DataSource } from 'typeorm';
import { ModuleRef } from '@nestjs/core';
import type { MiRemoteUser } from '@/models/User.js';
import type { HttpRequestService } from '@/core/HttpRequestService.js';
import type { FederatedInstanceService } from '@/core/FederatedInstanceService.js';
import { forkFlags } from '@/fork/flags.js';
import { MiForkRemoteAvatarDecoration } from './entity.js';
import { sanitizeRemoteAvatarDecorations, extractMisskeyUserIdFromUri, type SanitizedRemoteAvatarDecoration } from './sanitize.js';
import { invalidateForkRemoteAvatarDecorationCache } from './pack.js';

const FETCH_TIMEOUT_MS = 5000;
const MAX_RESPONSE_BYTES = 512 * 1024;

/** リモートユーザーの装飾を fork テーブルへ丸ごと入れ替える。空配列なら削除。 */
export async function replaceForkRemoteAvatarDecorations(db: DataSource, userId: string, decorations: SanitizedRemoteAvatarDecoration[]): Promise<void> {
	await db.transaction(async em => {
		// 同じユーザーの同時同期を直列化する
		await em.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`fork_remote_avatar_decoration:${userId}`]);
		const repo = em.getRepository(MiForkRemoteAvatarDecoration);
		await repo.delete({ userId });
		if (decorations.length > 0) {
			await repo.insert(decorations.map((d, i) => ({
				userId,
				decorationId: d.id,
				url: d.url,
				angle: d.angle ?? null,
				flipH: d.flipH ?? null,
				offsetX: d.offsetX ?? null,
				offsetY: d.offsetY ?? null,
				sortOrder: i,
				updatedAt: new Date(),
			})));
		}
	});
	invalidateForkRemoteAvatarDecorationCache(userId);
}

/**
 * フラグ ON のとき、リモート Misskey の users/show をポーリングして
 * そのユーザーの装飾を fork テーブルに保存する。
 */
export async function syncForkRemoteAvatarDecorations(moduleRef: ModuleRef, db: DataSource, user: Pick<MiRemoteUser, 'id' | 'host' | 'uri'>): Promise<void> {
	if (!forkFlags.avatar_decoration_federation) return;

	const remoteUserId = extractMisskeyUserIdFromUri(user.uri);
	if (remoteUserId == null) return;

	const federatedInstanceService = moduleRef.get<FederatedInstanceService>('FederatedInstanceService', { strict: false });
	const instance = await federatedInstanceService.fetch(user.host);
	if (instance == null || instance.softwareName !== 'misskey') return;

	const httpRequestService = moduleRef.get<HttpRequestService>('HttpRequestService', { strict: false });
	const res = await httpRequestService.send(`https://${instance.host}/api/users/show`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			userId: remoteUserId,
		}),
		timeout: FETCH_TIMEOUT_MS,
		size: MAX_RESPONSE_BYTES,
	});
	const json: unknown = await res.json();
	const decorations = sanitizeRemoteAvatarDecorations(json);
	// 応答が想定の形でない場合は既存の保存内容を残す
	if (decorations == null) return;

	await replaceForkRemoteAvatarDecorations(db, user.id, decorations);
}
