#!/usr/bin/env bash
set -euo pipefail
test "$GITHUB_REF" = refs/heads/main
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
root=$(git rev-parse --show-toplevel)
cd "$root"
paths=(ci/image .github/workflows/ci-image.yml)
source_revision=$(git log -1 --first-parent --format=%H -- "${paths[@]}")
git diff --quiet "$source_revision" HEAD -- "${paths[@]}"
input_id=$(git rev-parse HEAD:ci/image HEAD:.github/workflows/ci-image.yml | sha256sum | cut -d' ' -f1)
version=$(cat ci/image/VERSION)
# Recovery validates the reviewed image-input revision, not later product tests.
git checkout --detach "$source_revision"
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]
image="ghcr.io/${GITHUB_REPOSITORY,,}-ci"
repo_path="${image#ghcr.io/}"
source_url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
printf '%s' "$GH_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin
token=$(curl -fsS --max-time 60 -u "$GITHUB_ACTOR:$GH_TOKEN" \
  "https://ghcr.io/token?service=ghcr.io&scope=repository:$repo_path:pull,push" | jq -er .token)
echo "::add-mask::$token"
accept='application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json'
lookup() {
  local status digest
  status=$(curl -sS --max-time 60 -I -D "$tmp/headers" -o /dev/null -w '%{http_code}' \
    -H "Authorization: Bearer $token" -H "Accept: $accept" \
    "https://ghcr.io/v2/$repo_path/manifests/$version") || return 1
  case "$status" in
    200)
      digest=$(awk 'tolower($1)=="docker-content-digest:" {gsub(/\r/,"",$2);print $2}' "$tmp/headers")
      [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || return 1
      printf '%s\n' "$digest";;
    404) ;;
    *) echo "Registry lookup failed: HTTP $status" >&2; return 1;;
  esac
}
digest=$(lookup)
if [[ -z "$digest" ]]; then
  # Only reviewed, successfully validated inputs that actually reached main
  # may create a new version. Artifact is read as data, never executed.
  pr=$(gh api "repos/$GITHUB_REPOSITORY/commits/$source_revision/pulls" --jq \
    "[.[] | select(.merge_commit_sha == \"$source_revision\" and .base.ref == \"main\" and .merged_at != null)] | if length == 1 then .[0] else error(\"No unique integrated image-input PR\") end")
  pr_head=$(jq -er .head.sha <<< "$pr")
  run=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/ci-image.yml/runs?event=pull_request&head_sha=$pr_head&status=success&per_page=100" --jq \
    '.workflow_runs | map(select(.conclusion == "success" and .event == "pull_request")) | .[0].id')
  [[ "$run" =~ ^[0-9]+$ ]]
  gh run download "$run" --repo "$GITHUB_REPOSITORY" --name cci-image-validation --dir "$tmp/proof"
  proof="$tmp/proof/validation.txt"
  grep -Fx "head=$pr_head" "$proof"
  grep -Fx "tree=$(git rev-parse "$source_revision^{tree}")" "$proof"
  grep -Fx "inputs=$input_id" "$proof"
  grep -Fx "version=$version" "$proof"

  time docker build --platform linux/amd64 --progress plain --tag "$image:$version" \
    --label "org.opencontainers.image.source=$source_url" \
    --label "org.opencontainers.image.revision=$source_revision" \
    --label "org.opencontainers.image.version=$version" \
    --label "io.resolution-master.ci.inputs=$input_id" ci/image
  bash ci/image/validate.sh "$image:$version"
  # Do not overwrite a version even if another publisher created it meanwhile.
  latest=$(lookup)
  test -z "$latest"
  docker push "$image:$version"
  digest=$(lookup)
  test -n "$digest"
  docker image rm "$image:$version"
fi

time docker pull --platform linux/amd64 "$image@$digest"
docker image inspect "$image@$digest" | jq -e \
  --arg source "$source_url" --arg revision "$source_revision" --arg version "$version" --arg inputs "$input_id" '
  .[0] | .Os == "linux" and .Architecture == "amd64" and
  (.Config.Labels | .["org.opencontainers.image.source"] == $source and
    .["org.opencontainers.image.revision"] == $revision and
    .["org.opencontainers.image.version"] == $version and
    .["io.resolution-master.ci.inputs"] == $inputs)' >/dev/null
bash ci/image/validate.sh "$image@$digest"
compressed=$(curl -fsS --max-time 60 -H "Authorization: Bearer $token" -H "Accept: $accept" \
  "https://ghcr.io/v2/$repo_path/manifests/$digest" | jq -er '[.layers[].size] | add')
printf 'image=%s@%s\nversion=%s\nsource=%s\ninputs=%s\ncompressed_layer_bytes=%s\n' \
  "$image" "$digest" "$version" "$source_revision" "$input_id" "$compressed" | tee -a "$GITHUB_STEP_SUMMARY"
