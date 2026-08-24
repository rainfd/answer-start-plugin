#!/usr/bin/env bash
set -euo pipefail

repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
source_file="$repo_dir/../../answer-start-plugin.js"

[ -f "$source_file" ] || { echo "missing plugin source: $source_file" >&2; exit 1; }
grep -q "conversation.chat.assistant-actions" "$source_file"
grep -q "data-chat-flow-kind.*assistant-step" "$source_file"
grep -q "data-chat-anchor-key" "$source_file"
grep -q "scrollTo" "$source_file"
grep -q "behavior: 'smooth'" "$source_file"

printf '%s\n' 'static plugin checks passed'
