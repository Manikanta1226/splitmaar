#!/usr/bin/env bash
# check-settings.sh NAME...: fails with a clear message when a setting of the GitHub repository is missing or badly copied.
wrong=0
for name in "$@"; do
  value=${!name}
  kind=secret
  [[ "$name" == VITE_* ]] && kind=variable
  if [ -z "$value" ]; then
    echo "::error::The $kind $name is missing. Add it under Settings, Secrets and variables, Actions. README.md says what goes in."
    wrong=1
  elif [[ "$value" == [[:space:]]* || "$value" == *[[:space:]] || "$value" == https://*/ ]]; then
    echo "::error::The $kind $name begins or ends with a space, an empty line or a slash. Enter it again without that."
    wrong=1
  fi
done
exit "$wrong"
