/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { DI } from '@/di-symbols.js';
import type { Config } from '@/config.js';
import type { MiUser } from '@/models/User.js';
import { forkFlags } from '@/fork/flags.js';
import { MiForkRemoteAvatarDecoration } from './entity.js';
import type { DataSource } from 'typeorm';

const logger = new Logger('fork:avatar-decoration');

const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 5000;

type CacheEntry = {
	expiresAt: number;
	rows: MiForkRemoteAvatarDecoration[];
};

const cache = new Map<string, CacheEntry>();

export type PackedForkAvatarDecoration = {
	id: string;
	angle?: number;
	flipH?: boolean;
	offsetX?: number;
	offsetY?: number;
	url: string;
};

export function invalidateForkRemoteAvatarDecorationCache(userId: string): void {
	cache.delete(userId);
}

export function buildProxiedDecorationUrl(mediaProxy: string, rawUrl: string): string {
	return `${mediaProxy}/image.webp?url=${encodeURIComponent(rawUrl)}&fallback=1`;
}

async function loadRows(moduleRef: ModuleRef, userId: string): Promise<MiForkRemoteAvatarDecoration[]> {
	const now = Date.now();
	const cached = cache.get(userId);
	if (cached != null && cached.expiresAt > now) return cached.rows;

	const db = moduleRef.get<DataSource>(DI.db, { strict: false });
	const rows = await db.getRepository(MiForkRemoteAvatarDecoration).find({
		where: { userId },
		order: { sortOrder: 'ASC' },
	});

	if (cache.size >= CACHE_MAX_ENTRIES) {
		const oldest = cache.keys().next().value;
		if (oldest !== undefined) cache.delete(oldest);
	}
	cache.set(userId, { expiresAt: now + CACHE_TTL_MS, rows });
	return rows;
}

/**
 * ユーザーのパック時に avatarDecorations を返すフック。
 * - フラグ OFF、ローカルユーザー、該当データなし: 本家と同じ値（fallback）を返す
 * - フラグ ON のリモートユーザーで fork テーブルにデータがある: それを返す（URL はメディアプロキシ経由）
 */
export function packForkAvatarDecorations(
	moduleRef: ModuleRef,
	user: Pick<MiUser, 'id' | 'host'>,
	fallback: () => PackedForkAvatarDecoration[] | Promise<PackedForkAvatarDecoration[]>,
): PackedForkAvatarDecoration[] | Promise<PackedForkAvatarDecoration[]> {
	if (!forkFlags.avatar_decoration_federation || user.host == null) return fallback();

	return (async (): Promise<PackedForkAvatarDecoration[]> => {
		try {
			const rows = await loadRows(moduleRef, user.id);
			if (rows.length === 0) return await fallback();
			const config = moduleRef.get<Config>(DI.config, { strict: false });
			return rows.map(row => ({
				id: row.decorationId,
				angle: row.angle ?? undefined,
				flipH: row.flipH ?? undefined,
				offsetX: row.offsetX ?? undefined,
				offsetY: row.offsetY ?? undefined,
				url: buildProxiedDecorationUrl(config.mediaProxy, row.url),
			}));
		} catch (err) {
			logger.warn(`failed to load remote avatar decorations for ${user.id}: ${err instanceof Error ? err.message : String(err)}`);
			return await fallback();
		}
	})();
}
