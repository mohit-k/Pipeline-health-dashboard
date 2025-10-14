#!/bin/bash
set -euo pipefail

# ===== CONFIG =====
# Replace with your GitLab repos (without credentials)
REPOS=(
  "https://ssd-git.juniper.net/foghorn/cmgd.git"
  "https://ssd-git.juniper.net/foghorn/order-management.git"
  "https://ssd-git.juniper.net/foghorn/placement-service.git"
)

# ===== GET USER CREDENTIALS =====
read -p "Enter your GitLab username: " GITLAB_USER
read -s -p "Enter your GitLab Personal Access Token (PAT): " GITLAB_PAT
echo

# ===== FUNCTIONS =====

select_tag_for_repo() {
  local repo_url="$1"
  local repo_name
  repo_name=$(basename -s .git "$repo_url")

  echo
  echo "==============================="
  echo "📦 Repository: $repo_url"
  echo "Fetching tags (by last updated)..."
  echo "==============================="

  # Prefer GitLab API for last-updated ordering, fallback to git strategies
  tags=""

  # Build GitLab API URL (fetch more to sort client-side if needed)
  host=$(echo "$repo_url" | awk -F/ '{print $3}')
  project_path=$(echo "$repo_url" | sed -E 's#https?://[^/]+/##; s#\\.git$##')
  project_path_enc=$(echo "$project_path" | sed 's#/#%2F#g')
  api_url="https://$host/api/v4/projects/$project_path_enc/repository/tags?per_page=100"

  api_status=0
  if ! curl -sS -o /tmp/gitlab_tags.json -w "%{http_code}" -H "PRIVATE-TOKEN: $GITLAB_PAT" "$api_url" >/tmp/gitlab_tags.status; then
    api_status=0
  else
    api_status=$(cat /tmp/gitlab_tags.status)
  fi

  if [[ "$api_status" == "200" ]]; then
    if command -v jq >/dev/null 2>&1; then
      tags=$(jq -r 'sort_by(.commit.committed_date) | reverse | .[].name' /tmp/gitlab_tags.json | head -n 5)
    else
      # Fallback naive parse without jq (less robust)
      tags=$(cat /tmp/gitlab_tags.json \
        | tr '\n' ' ' \
        | sed 's/\\"/\u0000/g' \
        | grep -o '"name"\s*:\s*"[^"]*"' \
        | sed 's/"name"\s*:\s*"//; s/"$//' \
        | head -n 5 \
        | sed 's/\u0000/"/g')
    fi
  else
    if [[ "$api_status" == "404" ]]; then
      echo "⚠️  GitLab API returned 404 for $project_path. This can indicate a private project with insufficient PAT scope (need read_api/api) or an incorrect project path."
    elif [[ -n "$api_status" && "$api_status" != "0" ]]; then
      echo "⚠️  GitLab API HTTP $api_status; falling back to git."
    else
      echo "⚠️  Unable to reach GitLab API; falling back to git."
    fi
  fi

  if [[ -z "$tags" ]]; then
    # Fallback 1: try version sort from remote refs
    auth_url=$(echo "$repo_url" | sed "s#https://#https://${GITLAB_USER}:${GITLAB_PAT}@#")
    if output=$(git ls-remote --tags "$auth_url" 2>/dev/null); then
      tags=$(echo "$output" \
            | awk '{print $2}' \
            | sed 's#refs/tags/##; s/\^{}//' \
            | sort -Vr \
            | head -n 5)
    fi
  fi

  if [[ -z "$tags" ]]; then
    # Fallback 2: do a lightweight bare fetch and sort by tag creator date
    tmpdir=$(mktemp -d 2>/dev/null || mktemp -d -t git-tags)
    trap 'rm -rf "$tmpdir"' EXIT
    auth_url=$(echo "$repo_url" | sed "s#https://#https://${GITLAB_USER}:${GITLAB_PAT}@#")
    if git init --bare "$tmpdir/repo.git" >/dev/null 2>&1 \
       && git --git-dir="$tmpdir/repo.git" remote add origin "$auth_url" >/dev/null 2>&1 \
       && git --git-dir="$tmpdir/repo.git" fetch --tags --force --prune --depth=1 origin >/dev/null 2>&1; then
      tags=$(git --git-dir="$tmpdir/repo.git" for-each-ref --sort=-creatordate --format='%(refname:short)' refs/tags | head -n 5)
    else
      echo "❌ ERROR: Unable to fetch tags from $repo_url"
    fi
    rm -rf "$tmpdir"
    trap - EXIT
  fi

  if [[ -z "$tags" ]]; then
    echo "❌ No tags found for $repo_url"
    exit 1
  fi

  # Improve select prompt clarity (handle set -u when PS3 may be unset)
  old_ps3="${PS3-}"
  PS3="Select tag for $repo_name: "
  echo "Please choose the tag for $repo_name repo:"
  select tag in $tags; do
    if [[ -n "$tag" ]]; then
      echo "✅ You selected tag: $tag"
      echo "$tag"
      break
    else
      echo "Invalid choice. Try again."
    fi
  done
  if [[ -n "${old_ps3}" ]]; then
    PS3="$old_ps3"
  else
    unset PS3
  fi
}

# ===== MAIN =====
selected_tags=()

for repo in "${REPOS[@]}"; do
  tag=$(select_tag_for_repo "$repo")
  selected_tags+=("$tag")
done

echo
echo "===== Summary ====="
for i in "${!REPOS[@]}"; do
  echo "Repo: ${REPOS[$i]}"
  echo "Chosen Tag: ${selected_tags[$i]}"
  echo "-------------------"
done
