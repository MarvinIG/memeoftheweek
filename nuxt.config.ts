import { defineNuxtConfig } from 'nuxt/config'

export default defineNuxtConfig({
  compatibilityDate: '2026-01-01',
  devtools: { enabled: false },
  css: ['@mdi/font/css/materialdesignicons.css', '~/assets/main.css'],
  app: { head: { title: 'Meme of the Week', htmlAttrs: { lang: 'de' }, meta: [{ name: 'description', content: 'Ein Meme. Eine Woche. Eure Entscheidung.' }] } },
  /* Vuetify is registered in app/plugins/vuetify.ts. */
  build: { transpile: ['vuetify'] },
  nitro: { preset: 'node-server', externals: { external: ['node:sqlite'] }, typescript: { tsConfig: { compilerOptions: { allowImportingTsExtensions: true } } } },
  typescript: { strict: true, tsConfig: { compilerOptions: { allowImportingTsExtensions: true } } }
})
