#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# On the disposable Ubuntu 24.04 runner, avoid unrelated third-party feeds
# during both apt-get and Playwright's own --with-deps package installation.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test -s /etc/apt/sources.list.d/ubuntu.sources
sudo tee /etc/apt/apt.conf.d/99-gmakyr-sources >/dev/null <<'APT'
Dir::Etc::sourcelist "/etc/apt/sources.list.d/ubuntu.sources";
Dir::Etc::sourceparts "-";
APT
