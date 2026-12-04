#!/usr/bin/env bash
set -euo pipefail

# Idempotent setup for Solana (Agave) + Anchor CLI 0.31.1 inside WSL Ubuntu.
# Matches protocol/Anchor.toml (anchor_version = "0.31.1").

export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.cargo/bin:$HOME/.avm/bin:$PATH"

echo "=== Checking system dependencies ==="
sudo apt-get update -y
sudo apt-get install -y curl build-essential pkg-config libssl-dev libudev-dev llvm clang

if ! command -v cargo >/dev/null 2>&1; then
  echo "=== Installing Rust ==="
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
  source "$HOME/.cargo/env"
fi

if ! command -v solana >/dev/null 2>&1; then
  echo "=== Installing Agave / Solana CLI ==="
  sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
  export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
fi

if ! command -v avm >/dev/null 2>&1; then
  echo "=== Installing Anchor Version Manager (avm) ==="
  cargo install --git https://github.com/coral-xyz/anchor avm --locked --force
fi

echo "=== Installing Anchor 0.31.1 ==="
avm install 0.31.1
avm use 0.31.1

echo "=== Verifying toolchain ==="
rustc --version
cargo --version
solana --version
anchor --version
cargo-build-sbf --version || true

echo "Done. Ensure ~/.local/share/solana/install/active_release/bin and ~/.avm/bin are on PATH."
