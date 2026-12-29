import { defineConfig, globalIgnores } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores(['**/.expo/', 'apps/mobile/dist/', 'apps/mobile/ios/', 'apps/mobile/android/']),
  tseslint.configs.recommended,
  { files: ['apps/mobile/**/*.{ts,tsx}'], extends: [reactHooks.configs.flat.recommended] },
])
