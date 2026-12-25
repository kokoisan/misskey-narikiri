#!/usr/bin/env bash
# SPDX-FileCopyrightText: tpp57
# SPDX-License-Identifier: AGPL-3.0-only
#
# グローバル環境を汚さないローカルテスト環境（PostgreSQL + Redis）。
# - ツールは scripts/fork/dev-env の flake から供給する（グローバル install なし）
# - データ・ログ・PID はすべて .fork-test/ 配下。システムのサービスや既定ポートには触れない
# - .fork-test/ は .git/info/exclude にだけ追記する（リポジトリの .gitignore は変えない）
#
# 使い方:
#   scripts/fork/test-env.sh up        PostgreSQL と Redis を起動する
#   scripts/fork/test-env.sh down      停止する（データは残る）
#   scripts/fork/test-env.sh status    状態を表示する
#   scripts/fork/test-env.sh reset-db  test-misskey データベースを作り直す
#   scripts/fork/test-env.sh destroy   停止して .fork-test/ を削除する
#   scripts/fork/test-env.sh run <cmd...>  起動してから、リポジトリルートでコマンドを実行する
#                                       （pnpm のストア等も .fork-test/ 配下に閉じ込める）
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DEV_ENV="$ROOT/scripts/fork/dev-env"

# どのサブコマンドでも flake のツールチェーン経由で実行する（グローバル環境に依存しない）
if [ "${NARIKIRI_DEV_ENV:-}" != "1" ]; then
	exec nix develop "$DEV_ENV" --command env NARIKIRI_DEV_ENV=1 bash "$0" "$@"
fi

export pnpm_config_manage_package_manager_versions=false

STATE_DIR="${FORK_TEST_STATE_DIR:-$ROOT/.fork-test}"
PGDATA="$STATE_DIR/postgres"
PGSOCK="$STATE_DIR/postgres-socket"
PGLOG="$STATE_DIR/postgres.log"
PGPORT=54312
REDISDIR="$STATE_DIR/redis"
REDISLOG="$STATE_DIR/redis.log"
REDIS_PID="$STATE_DIR/redis.pid"
REDISPORT=56312
DB_NAME="test-misskey"

log() { printf '==> %s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

ensure_git_exclude() {
	local exclude="$ROOT/.git/info/exclude"
	[ -d "$ROOT/.git" ] || return 0
	mkdir -p "$ROOT/.git/info"
	if ! grep -qxF '.fork-test/' "$exclude" 2>/dev/null; then
		printf '\n# fork test env\n.fork-test/\n' >> "$exclude"
	fi
}

ensure_config() {
	if [ ! -f "$ROOT/.config/test.yml" ]; then
		mkdir -p "$ROOT/.config"
		cp "$ROOT/.github/misskey/test.yml" "$ROOT/.config/test.yml"
		log ".config/test.yml を作成しました（.github/misskey/test.yml からコピー、git 管理外）"
	fi
}

port_in_use() {
	(exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

redis_pid() {
	if [ -f "$REDIS_PID" ]; then cat "$REDIS_PID"; fi
}

redis_running() {
	local pid
	pid="$(redis_pid)"
	[ -n "$pid" ] || return 1
	kill -0 "$pid" 2>/dev/null || return 1
	tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -q 'redis-server' || return 1
	return 0
}

pg_running() {
	[ -s "$PGDATA/PG_VERSION" ] && pg_ctl -D "$PGDATA" status >/dev/null 2>&1
}

init_dirs() {
	mkdir -p "$STATE_DIR" "$PGSOCK" "$REDISDIR"
	if [ ! -s "$PGDATA/PG_VERSION" ]; then
		log "PostgreSQL のデータディレクトリを初期化: $PGDATA"
		initdb -D "$PGDATA" -U postgres --auth=trust --encoding=UTF8 --locale=C >/dev/null
	fi
}

start_pg() {
	if pg_running; then
		log "PostgreSQL は起動済み (127.0.0.1:$PGPORT)"
		return 0
	fi
	if port_in_use "$PGPORT"; then
		die "127.0.0.1:$PGPORT は別のプロセスが使っています"
	fi
	log "PostgreSQL を起動 (127.0.0.1:$PGPORT, data: $PGDATA)"
	pg_ctl -D "$PGDATA" -l "$PGLOG" -o "-h 127.0.0.1 -p $PGPORT -k $PGSOCK" -w start >/dev/null
}

start_redis() {
	if redis_running; then
		log "Redis は起動済み (127.0.0.1:$REDISPORT)"
		return 0
	fi
	rm -f "$REDIS_PID"
	if port_in_use "$REDISPORT"; then
		die "127.0.0.1:$REDISPORT は別のプロセスが使っています"
	fi
	log "Redis を起動 (127.0.0.1:$REDISPORT, dir: $REDISDIR)"
	redis-server \
		--bind 127.0.0.1 \
		--port "$REDISPORT" \
		--dir "$REDISDIR" \
		--save "" \
		--appendonly no \
		--daemonize yes \
		--pidfile "$REDIS_PID" \
		--logfile "$REDISLOG"
	local i
	for i in $(seq 1 50); do
		if redis-cli -h 127.0.0.1 -p "$REDISPORT" ping 2>/dev/null | grep -q PONG; then
			return 0
		fi
		sleep 0.1
	done
	die "Redis が起動しませんでした（$REDISLOG を確認してください）"
}

ensure_db() {
	if ! psql -h 127.0.0.1 -p "$PGPORT" -U postgres -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$DB_NAME'" | grep -q 1; then
		createdb -h 127.0.0.1 -p "$PGPORT" -U postgres "$DB_NAME"
		log "データベース $DB_NAME を作成しました"
	fi
}

do_up() {
	ensure_git_exclude
	ensure_config
	init_dirs
	start_pg
	start_redis
	ensure_db
	log "準備完了: postgres=127.0.0.1:$PGPORT/$DB_NAME redis=127.0.0.1:$REDISPORT"
}

do_down() {
	if redis_running; then
		local pid
		pid="$(redis_pid)"
		kill "$pid" 2>/dev/null || true
		local i
		for i in $(seq 1 50); do
			kill -0 "$pid" 2>/dev/null || break
			sleep 0.1
		done
		log "Redis を停止しました"
	fi
	rm -f "$REDIS_PID"
	if pg_running; then
		pg_ctl -D "$PGDATA" -m fast -w stop >/dev/null
		log "PostgreSQL を停止しました"
	fi
}

do_status() {
	printf 'state dir: %s\n' "$STATE_DIR"
	if pg_running; then
		printf 'postgres: running (127.0.0.1:%s/%s)\n' "$PGPORT" "$DB_NAME"
	else
		printf 'postgres: stopped\n'
	fi
	if redis_running; then
		printf 'redis: running (127.0.0.1:%s)\n' "$REDISPORT"
	else
		printf 'redis: stopped\n'
	fi
}

do_reset_db() {
	do_up >/dev/null
	dropdb -h 127.0.0.1 -p "$PGPORT" -U postgres --if-exists --force "$DB_NAME"
	createdb -h 127.0.0.1 -p "$PGPORT" -U postgres "$DB_NAME"
	log "データベース $DB_NAME を作り直しました"
}

do_destroy() {
	[ -z "${FORK_TEST_STATE_DIR:-}" ] || die "FORK_TEST_STATE_DIR 指定時は destroy を使えません"
	do_down
	rm -rf "$STATE_DIR"
	log "$STATE_DIR を削除しました"
}

usage() {
	sed -n '8,21p' "$0" | sed 's/^# \{0,1\}//'
}

cmd="${1:-}"
case "$cmd" in
	up) do_up ;;
	down) do_down ;;
	status) do_status ;;
	reset-db) do_reset_db ;;
	destroy) do_destroy ;;
	run)
		[ "$#" -ge 2 ] || die "run にはコマンドを指定してください"
		do_up
		export PNPM_HOME="$STATE_DIR/pnpm-home"
		export pnpm_config_frozen_lockfile=true
		export npm_config_store_dir="$STATE_DIR/pnpm-store"
		export pnpm_config_store_dir="$STATE_DIR/pnpm-store"
		export npm_config_cache_dir="$STATE_DIR/pnpm-cache"
		export XDG_CACHE_HOME="$STATE_DIR/xdg-cache"
		export XDG_DATA_HOME="$STATE_DIR/xdg-data"
		export XDG_STATE_HOME="$STATE_DIR/xdg-state"
		cd "$ROOT"
		exec "${@:2}"
		;;
	*) usage; [ -n "$cmd" ] && exit 2 || exit 0 ;;
esac
