{
  description = "misskey-narikiri isolated test environment (node, pnpm, postgresql, redis)";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forAllSystems = nixpkgs.lib.genAttrs systems;
    in
    {
      devShells = forAllSystems (system:
        let
          pkgs = import nixpkgs { inherit system; };
        in
        {
          default = pkgs.mkShell {
            packages = [
              pkgs.nodejs_24
              pkgs.pnpm
              pkgs.postgresql_18
              pkgs.redis
            ];

            shellHook = ''
              export NARIKIRI_DEV_ENV=1
              # リポジトリの packageManager は pnpm 12.24.0 だが、nixpkgs の pnpm (12.9.0) を
              # そのまま使う。ズレを検知して汎用バイナリをダウンロードさせない（NixOS では動かない）
              export pnpm_config_manage_package_manager_versions=false
            '';
          };
        });
    };
}
