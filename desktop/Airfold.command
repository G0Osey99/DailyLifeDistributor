#!/bin/zsh
cd "${0:A:h}" || exit 1
if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  source "$HOME/.nvm/nvm.sh"
  nvm use 24 || exit 1
fi
[[ -d node_modules ]] || npm ci || exit 1
npm start
