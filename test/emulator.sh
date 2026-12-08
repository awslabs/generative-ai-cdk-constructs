#!/usr/bin/env bash
#
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# Licensed under the Apache License, Version 2.0 (the "License"). You may not use this file except in compliance
# with the License. A copy of the License is located at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# or in the 'license' file accompanying this file. This file is distributed on an 'AS IS' BASIS, WITHOUT WARRANTIES
# OR CONDITIONS OF ANY KIND, express or implied. See the License for the specific language governing permissions
# and limitations under the License.
#
# Deploys the CDK integration tests to a local AWS Emulator
# (https://docs.aws.amazon.com/emulator/latest/userguide/) instead of a real AWS account. Requires Docker.
#
#   test/emulator.sh integ [name...]   deploy + destroy integ tests on a fresh emulator (default: all but SKIP)
#   test/emulator.sh up                start an emulator and bootstrap the CDK in it
#   test/emulator.sh env               print the settings that point AWS tools at it: eval "$(test/emulator.sh env)"
#   test/emulator.sh down              stop it (all emulated resources are lost)
#   test/emulator.sh upgrade           pin the latest emulator release in this file
#
# EMULATOR_KEEP=1 makes `integ` skip the destroy and leave the emulator running, to inspect what was deployed.
set -euo pipefail
unset CDPATH
cd "$(dirname "$0")/.."

# The emulator release is pinned, with the checksum of its package for each architecture, because AWS
# publishes new releases several times a day and they can change test results. AWS only patches the
# latest release, so the upgrade-emulator workflow moves the pin forward every week: `upgrade` below
# rewrites VERSION and the two checksums. After a move, re-check SKIP and REGIONS below.
VERSION=1.0.1111
SHA256_AARCH64=c45fab4f7546fe57dee84a451e8f3382d6b965da090316d7ceeccb1f621d97ae
SHA256_X86_64=8e6506cf348f4c5a36530778cfe30fe85d21739da7d57abe9f627ae8328d356a
PACKAGES=https://downloads.aws.com/aws-emulator/packages/aws-emulator/LTS

PORT="${EMULATOR_PORT:-9297}" # set EMULATOR_PORT to run several emulators side by side
NAME="aws-emulator-$PORT"
IMAGE=generative-ai-cdk-constructs-aws-emulator
FILES="$HOME/.aws/emulator" # the emulator writes this run's credentials and certificate to $FILES/$PORT
# Regions the integ tests deploy to; the CDK is bootstrapped in each. The user guide recommends one
# region per emulator because most resources are not kept apart by region. Sharing one works here
# because this release keeps CloudFormation stacks and SSM parameters per region, and the tests are
# deployed and destroyed one after the other.
REGIONS="us-east-1 eu-central-1"
# Integ tests the emulator cannot deploy yet; naming one explicitly still runs it.
#   kendra-genai: AWS::Kendra::Index is accepted but not created, so its Arn attribute is index/<name>
#                 instead of index/<id> and the knowledge base that references it is rejected
# AWS::Bedrock::Agent is accepted without being created too, so a green run says nothing about the
# agents themselves (the other resources of those stacks are really created).
SKIP="kendra-genai"
KEEP="${EMULATOR_KEEP:-}"
STARTED="" # set once this run has started an emulator: `integ` only ever stops its own
SELF="$0"  # how to call this script again for the same emulator, for the hints it prints
[ "$PORT" = 9297 ] || SELF="EMULATOR_PORT=$PORT $0"

# Points AWS tools at the emulator: its endpoint, the keys it generated for this run (real AWS rejects
# them) and its certificate authority, which becomes the only one the AWS CLI and the CDK CLI trust.
# Other sources of credentials and endpoints are cleared, and the emulator is never reached through a proxy.
emulator_env() {
  # shellcheck disable=SC2046
  echo unset AWS_PROFILE AWS_DEFAULT_PROFILE AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN \
    AMAZON_ACCESS_KEY_ID AMAZON_SECRET_ACCESS_KEY AMAZON_SESSION_TOKEN AWS_ROLE_ARN AWS_WEB_IDENTITY_TOKEN_FILE \
    AWS_CONTAINER_CREDENTIALS_RELATIVE_URI AWS_CONTAINER_CREDENTIALS_FULL_URI AWS_IGNORE_CONFIGURED_ENDPOINT_URLS \
    $(env | sed -n 's/^\(AWS_ENDPOINT_URL_[A-Za-z0-9_]*\)=.*/\1/p')
  printf 'export %s=%q\n' \
    AWS_ENDPOINT_URL "https://127.0.0.1:$PORT" \
    AWS_SHARED_CREDENTIALS_FILE "$FILES/$PORT/emulator_credentials" \
    AWS_CONFIG_FILE "$FILES/$PORT/config" \
    AWS_CA_BUNDLE "$FILES/$PORT/ca.pem" \
    NODE_EXTRA_CA_CERTS "$FILES/$PORT/ca.pem" \
    AWS_EC2_METADATA_DISABLED true \
    AWS_DISABLE_HOST_PREFIX_INJECTION true \
    AWS_REGION us-east-1 \
    AWS_DEFAULT_REGION us-east-1 \
    NO_PROXY "127.0.0.1${NO_PROXY:+,$NO_PROXY}" \
    no_proxy "127.0.0.1${no_proxy:+,$no_proxy}"
}

healthy() {
  curl -sf --max-time 5 --noproxy 127.0.0.1 --cacert "$FILES/$PORT/ca.pem" \
    "https://127.0.0.1:$PORT/__admin/health" >/dev/null 2>&1
}

down() {
  docker stop "$NAME" >/dev/null 2>&1 || true # a clean stop lets the emulator delete its files
  docker rm "$NAME" >/dev/null 2>&1 || true
}

up() {
  local arch sha256 region envs=""
  if [ -n "$(docker ps -q --filter "name=^${NAME}\$")" ]; then
    echo "An emulator already runs on port $PORT: run '$SELF down' first, or set EMULATOR_PORT" >&2
    exit 1
  fi
  docker rm "$NAME" >/dev/null 2>&1 || true
  echo "Building the emulator image if needed (the first time downloads about 250 MB)"
  # The package must match the architecture of the Docker server, which is not always this shell's.
  case "$(docker version --format '{{.Server.Arch}}')" in
    arm64 | aarch64) arch=aarch64 sha256=$SHA256_AARCH64 ;;
    *) arch=x86_64 sha256=$SHA256_X86_64 ;;
  esac
  # AWS publishes no image. This is the Dockerfile from the user guide ("Getting started with Docker"),
  # with the package pinned, verified, and downloaded in the RUN step so that it is not kept in a layer.
  docker build -q -t "$IMAGE" - >/dev/null <<EOF
FROM public.ecr.aws/amazonlinux/amazonlinux:2023-minimal
RUN curl -fsSLo /tmp/aws-emulator.rpm $PACKAGES/aws-emulator-$VERSION-1-$arch.rpm \\
    && echo "$sha256  /tmp/aws-emulator.rpm" | sha256sum -c - \\
    && rpm -i /tmp/aws-emulator.rpm && rm /tmp/aws-emulator.rpm \\
    && mkdir -p /home/emulator && chown 1000 /home/emulator
USER 1000
ENV HOME=/home/emulator EMULATOR_BIND_ADDRESS=0.0.0.0
ENTRYPOINT ["aws-emulator"]
EOF
  mkdir -p "$FILES"
  echo "Starting AWS Emulator $VERSION on port $PORT"
  # Telemetry is off: contributors and CI should not report usage data by default.
  # A forgotten emulator stops by itself after an hour without requests.
  docker run -d --name "$NAME" --memory=2g --memory-swap=2g --user "$(id -u):$(id -g)" \
    -p "127.0.0.1:$PORT:$PORT" -e HOME="$HOME" -v "$FILES:$FILES" \
    "$IMAGE" -p "$PORT" --telemetry off --idle-timeout 3600 >/dev/null
  STARTED=1
  for _ in $(seq 60); do
    ! healthy || break
    sleep 1
  done
  healthy || { echo "AWS Emulator did not start:" >&2; docker logs --tail 50 "$NAME" >&2 || true; exit 1; }
  eval "$(emulator_env)"
  for region in $REGIONS; do envs="$envs aws://000000000000/$region"; done
  # shellcheck disable=SC2086
  npx cdk bootstrap --no-notices --no-version-reporting $envs
}

integ() {
  local file name out files="" passed="" failed=""
  if [ $# -eq 0 ]; then
    for file in $(find test -name '*.integ.ts' | sort); do
      name=$(basename "$file" .integ.ts)
      case " $SKIP " in
        *" $name "*) echo "SKIP $name: not deployable on the emulator yet (see SKIP in $0)" ;;
        *) files="$files $file" ;;
      esac
    done
  else
    for name in "$@"; do
      file=$(find test -name "$name.integ.ts")
      [ -n "$file" ] || { echo "No integ test named '$name'" >&2; exit 2; }
      files="$files $file"
    done
  fi
  [ -n "$files" ] || { echo "No integ tests found" >&2; exit 2; }
  trap '[ -z "$STARTED" ] || [ "$KEEP" = 1 ] || down' EXIT
  up
  for file in $files; do
    name=$(basename "$file" .integ.ts)
    out="$(dirname "$file")/.tmp/$name.integ/emulator.cdk.out"
    # Same synth options as the projen integ:<name>:deploy task, so what gets deployed is what the
    # snapshot holds. Unlike that task this neither rewrites the snapshot nor asks before destroying.
    if npx cdk deploy --app "ts-node -P test/tsconfig.json $file" --no-notices --no-version-reporting \
      --no-asset-metadata --no-path-metadata --require-approval=never -o "$out" '**' \
      && { [ "$KEEP" = 1 ] || npx cdk destroy --app "$out" --no-notices --no-version-reporting --force '**'; }; then
      passed="$passed $name"
    else
      failed="$failed $name"
    fi
  done
  echo "Passed on the emulator:${passed:- none}"
  [ "$KEEP" != 1 ] || echo "The emulator keeps running: eval \"\$($SELF env)\" to use it, '$SELF down' to stop it"
  if [ -n "$failed" ]; then
    echo "FAILED on the emulator:$failed" >&2
    healthy || { echo "The emulator is not running any more:" >&2; docker logs --tail 50 "$NAME" >&2 || true; }
    exit 1
  fi
}

# Moves the pin to the latest release: rewrites VERSION and the two checksums at the top of this file.
upgrade() {
  local latest aarch64 x86_64 line
  # The index lists the releases that have a package, as 1.0.1111.1 for 1.0.1111, in no documented order.
  latest=$(curl -fsSL "$PACKAGES/versions.json" | grep -oE '"version": *"[0-9.]+"' \
    | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | sort -t. -k1,1n -k2,2n -k3,3n | tail -1) \
    || { echo "No release found in $PACKAGES/versions.json" >&2; exit 1; }
  if [ "$latest" = "$VERSION" ]; then
    echo "AWS Emulator $VERSION is the latest release"
    return
  fi
  echo "Pinning AWS Emulator $latest instead of $VERSION (downloads about 250 MB per architecture)"
  # Trusts the HTTPS download, as pinning by hand did. To check AWS's signature as well, verify
  # <package>.sig against https://downloads.aws.com/keys/gpg/current.asc, with the key fingerprint pinned here.
  aarch64=$(curl -fsSL "$PACKAGES/aws-emulator-$latest-1-aarch64.rpm" | shasum -a 256 | cut -d' ' -f1)
  x86_64=$(curl -fsSL "$PACKAGES/aws-emulator-$latest-1-x86_64.rpm" | shasum -a 256 | cut -d' ' -f1)
  # With a backup suffix, -i works with both GNU and BSD sed. It writes a new file, so bash goes on reading
  # this script from the old one.
  sed -i.bak -e "s/^VERSION=.*/VERSION=$latest/" -e "s/^SHA256_AARCH64=.*/SHA256_AARCH64=$aarch64/" \
    -e "s/^SHA256_X86_64=.*/SHA256_X86_64=$x86_64/" test/emulator.sh
  # A pin line that sed no longer matches would otherwise leave a stale or half-moved pin behind a success message.
  for line in "VERSION=$latest" "SHA256_AARCH64=$aarch64" "SHA256_X86_64=$x86_64"; do
    grep -qxF "$line" test/emulator.sh \
      || { mv test/emulator.sh.bak test/emulator.sh; echo "Could not write $line to test/emulator.sh" >&2; exit 1; }
  done
  rm test/emulator.sh.bak
  echo "Pinned AWS Emulator $latest: re-check SKIP and REGIONS in test/emulator.sh"
}

case "${1:-}" in
  integ) shift; integ "$@" ;;
  up) up ;;
  env) emulator_env ;;
  down) down ;;
  upgrade) upgrade ;;
  *) echo "usage: $0 integ [name...] | up | env | down | upgrade" >&2; exit 2 ;;
esac
