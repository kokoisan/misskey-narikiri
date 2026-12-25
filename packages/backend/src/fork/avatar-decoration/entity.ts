/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Entity, PrimaryColumn, Column } from 'typeorm';
import { id } from '@/models/util/id.js';

/**
 * リモートユーザーのアバターデコレーション（API ポーリングで取得したもの）。
 * 既存の avatar_decoration テーブルには入れず、ここにだけ保存する。
 */
@Entity('fork_remote_avatar_decoration')
export class MiForkRemoteAvatarDecoration {
	@PrimaryColumn(id())
	public userId: string;

	@PrimaryColumn(id())
	public decorationId: string;

	@Column('varchar', { length: 1024 })
	public url: string;

	@Column('double precision', { nullable: true })
	public angle: number | null;

	@Column('boolean', { nullable: true })
	public flipH: boolean | null;

	@Column('double precision', { nullable: true })
	public offsetX: number | null;

	@Column('double precision', { nullable: true })
	public offsetY: number | null;

	@Column('integer', { default: 0 })
	public sortOrder: number;

	@Column('timestamp with time zone', { default: () => 'CURRENT_TIMESTAMP' })
	public updatedAt: Date;
}
