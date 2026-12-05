#!/usr/bin/env bash
set -euo pipefail

# Idempotent setup for Solana (Agave) + Anchor CLI 0.31.1 inside WSL Ubuntu.
# Matches protocol/Anchor.toml (anchor_version = "0.31.1", solana_version = "4.4.2").

export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.avm/bin:$HOME/.cargo/bin:$PATH"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROTOCOL_DIR="$(cd "$SCRIPT_DIR/../protocol" && pwd)"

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

# Verify inside protocol/ so AVM respects [toolchain] solana_version in Anchor.toml
# instead of downgrading Solana CLI to 2.1.0 (which lacks edition2024 support).
cd "$PROTOCOL_DIR"

echo "=== Verifying toolchain ==="
rustc --version
cargo --version
solana --version
anchor --version
cargo-build-sbf --version || true

echo "Done. Ensure ~/.local/share/solana/install/active_release/bin and ~/.avm/bin are on PATH."
