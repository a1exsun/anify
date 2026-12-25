export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'header-max-length': [2, 'always', 200],
    'header-min-length': [2, 'always', 80],
    'subject-case': [2, 'always', 'sentence-case'],
    'body-max-line-length': [0],
  },
}
