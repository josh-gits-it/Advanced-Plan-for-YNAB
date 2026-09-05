module.exports = {
    root: true,
    extends: [
        'eslint:recommended',
        'plugin:svelte/recommended',
        'prettier' // This tells ESLint to let Prettier handle formatting
    ],
    parserOptions: {
        sourceType: 'module',
        ecmaVersion: 2020,
        extraFileExtensions: ['.svelte']
    },
    env: {
        browser: true,
        es2017: true,
        node: true,
        webextensions: true // CRITICAL FOR BROWSER EXTENSIONS
    }
};