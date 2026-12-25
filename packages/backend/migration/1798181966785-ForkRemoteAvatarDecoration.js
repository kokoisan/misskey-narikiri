/*
 * SPDX-FileCopyrightText: tpp57
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class ForkRemoteAvatarDecoration1798181966785 {
	name = 'ForkRemoteAvatarDecoration1798181966785';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "fork_remote_avatar_decoration" ("userId" character varying(32) NOT NULL, "decorationId" character varying(32) NOT NULL, "url" character varying(1024) NOT NULL, "angle" double precision, "flipH" boolean, "offsetX" double precision, "offsetY" double precision, "sortOrder" integer NOT NULL DEFAULT 0, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_fork_remote_avatar_decoration" PRIMARY KEY ("userId", "decorationId"), CONSTRAINT "FK_fork_remote_avatar_decoration_userId" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION)`);
	}

	async down(queryRunner) {
		await queryRunner.query(`DROP TABLE "fork_remote_avatar_decoration"`);
	}
}
