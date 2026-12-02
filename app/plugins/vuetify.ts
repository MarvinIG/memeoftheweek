import 'vuetify/styles'
import { createVuetify } from 'vuetify'
import { VApp, VMain, VBtn, VBtnToggle, VCard, VCardActions, VCardText, VChip, VDialog, VDivider, VFileInput, VForm, VIcon, VList, VListItem, VSelect, VSnackbar, VSpacer, VTable, VTextField, VAlert } from 'vuetify/components'
const components = { VApp, VMain, VBtn, VBtnToggle, VCard, VCardActions, VCardText, VChip, VDialog, VDivider, VFileInput, VForm, VIcon, VList, VListItem, VSelect, VSnackbar, VSpacer, VTable, VTextField, VAlert }
import * as directives from 'vuetify/directives'
import { de } from 'vuetify/locale'
export default defineNuxtPlugin(app => {
  app.vueApp.use(createVuetify({
    components, directives,
    locale: { locale: 'de', messages: { de } },
    theme: { defaultTheme: 'dark', themes: { dark: { colors: { primary: '#D5F56B', secondary: '#B8A0FF', background: '#111311', surface: '#1C201C', error: '#FF8B8B' } } } },
    defaults: { VBtn: { rounded: 'lg', style: 'text-transform:none;letter-spacing:0;font-weight:700' }, VCard: { rounded: 'xl', elevation: 0 }, VTextField: { variant: 'outlined' }, VSelect: { variant: 'outlined' } }
  }))
})
