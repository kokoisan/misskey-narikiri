/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

/**
 * フォークのパス区分。このファイルの変更は Fork-Infra コミットで行う。
 * 区分の意味は FORK.md の「パスの区分」を参照。
 */

/** フォーク領域: 自由に変更できる */
export const FORK_AREA_PREFIXES = [
	'packages/backend/src/fork/',
	'packages/frontend/src/fork/',
	'packages/frontend-shared/src/fork/',
];

/** 台帳: 機能コミットも変更できる管理ファイル */
export const LEDGER_FILES = new Set([
	'FORK.md',
	'docs/fork/features.json',
]);

/** 基盤: Fork-Infra コミットだけが変更できる */
export const INFRA_PREFIXES = [
	'docs/fork/',
	'scripts/fork/',
	'.github/workflows/fork',
];

export const INFRA_FILES = new Set([
	'README.md',
]);

/** 機能許可リスト: 本家ファイルのうち機能コミットが変更できるもの */
export const FEATURE_UPSTREAM_FILES = new Set([
	// 本家への登録フック
	'packages/backend/src/server/api/EndpointsModule.ts',
	'packages/backend/src/postgres.ts',
	'packages/backend/src/server/api/endpoints/meta.ts',
	// リモートユーザー更新時のフック（avatar-decoration-federation で追加）
	'packages/backend/src/core/activitypub/models/ApPersonService.ts',
	// ユーザーをパックするときのフック（avatar-decoration-federation で追加）
	'packages/backend/src/core/entities/UserEntityService.ts',
]);

/** migration は新規追加のみ */
export const MIGRATION_PREFIX = 'packages/backend/migration/';

/** 生成物: どのコミットでも変更禁止（全 OFF で本家と同一に保つ） */
export const GENERATED_PREFIXES = [
	'packages/misskey-js/src/autogen/',
	'packages/misskey-js/etc/',
];
