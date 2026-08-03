import nextConfig from 'eslint-config-next/core-web-vitals'

const config = [
  ...nextConfig,
  {
    ignores: ['.next/**', 'node_modules/**', 'tsconfig.tsbuildinfo'],
    rules: {
      // Existing readNeo pages intentionally initialize browser-only state in effects.
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/purity': 'off',
    },
  },
]

export default config
