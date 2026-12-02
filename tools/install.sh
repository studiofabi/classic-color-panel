#!/bin/sh
# Installs a built .ccx into Premiere with Adobe's Unified Plugin Installer Agent.
set -e
UPIA="/Library/Application Support/Adobe/Adobe Desktop Common/RemoteComponents/UPI/UnifiedPluginInstallerAgent/UnifiedPluginInstallerAgent.app/Contents/MacOS/UnifiedPluginInstallerAgent"
"$UPIA" --remove "Classic Color" >/dev/null 2>&1 || true
"$UPIA" --install "$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
