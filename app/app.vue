<script setup lang="ts">
import type { User, Role } from '../shared/types'
const { data, message, busy, load, action } = useGame()
await load()
const username = ref(''), password = ref('')
const adminOpen = ref(false), users = ref<User[]>([])
const newName = ref(''), newPassword = ref(''), newRoles = ref<Role[]>(['member'])
const editing = ref<number | null>(null)
const roleItems = [{ title: 'Admin', value: 'admin' }, { title: 'Memelead', value: 'memelead' }, { title: 'Member', value: 'member' }]
async function login() { if (await action('login', { username: username.value, password: password.value })) password.value = '' }
async function openAdmin() { adminOpen.value = true; await refreshUsers() }
async function refreshUsers() {
  try { users.value = await $fetch<User[]>('/api/users') } catch { message.value = 'Nutzer konnten nicht geladen werden.' }
}
function edit(user: User) { editing.value = user.id; newName.value = user.username; newRoles.value = [...user.roles]; newPassword.value = '' }
function reset() { editing.value = null; newName.value = ''; newPassword.value = ''; newRoles.value = ['member'] }
async function saveUser() {
  const body = { id: editing.value, username: newName.value, password: newPassword.value, roles: newRoles.value }
  if (await action('users', body, editing.value ? 'PATCH' : 'POST')) {
    reset()
    if (!data.value) adminOpen.value = false
    else if (!data.value.user.roles.includes('admin')) adminOpen.value = false
    else await refreshUsers()
  }
}
</script>

<template>
  <v-app>
    <header class="topbar">
      <NuxtLink to="/" class="brand"><span class="brand-icon">m.</span><span>meme<span class="brand-light">oftheweek</span></span></NuxtLink>
      <div v-if="data" class="account">
        <v-btn v-if="data.user.roles.includes('admin')" variant="text" prepend-icon="mdi-account-cog-outline" @click="openAdmin">Nutzer</v-btn>
        <span>{{ data.user.username }}</span>
        <v-btn icon="mdi-logout" variant="text" aria-label="Abmelden" @click="action('logout')" />
      </div>
      <span v-else class="muted">Kleine Runde. Große Memes.</span>
    </header>
    <v-main>
      <template v-if="data">
        <nav class="navigation" aria-label="Hauptnavigation">
          <NuxtLink to="/" exact-active-class="selected"><v-icon icon="mdi-view-grid-outline" /> Meme View</NuxtLink>
          <NuxtLink to="/upload" active-class="selected"><v-icon icon="mdi-tray-arrow-up" /> Contender Upload</NuxtLink>
          <NuxtLink to="/ranking" active-class="selected"><v-icon icon="mdi-podium" /> Ranking</NuxtLink>
        </nav>
        <div class="page"><NuxtPage /></div>
      </template>
      <section v-else class="login-wrap">
        <div class="login-copy"><span class="eyebrow">DER GRUPPENCHAT HAT ENTSCHIEDEN.</span><h1>Dein Meme.<br>Unser Highlight.</h1><p class="muted">Ein Meme pro Woche. Eure Stimmen.<br>Ein Platz in der Hall of Fame.</p><div class="login-sticker">100%<br><small>community approved</small></div></div>
        <v-card class="login-card pa-8">
          <span class="eyebrow">WILLKOMMEN IM CLUB</span><h2 class="mt-3 mb-2">Die Bühne gehört euch.</h2><p class="muted mb-7">Melde dich mit deinem Team-Account an.</p>
          <v-form @submit.prevent="login">
            <v-text-field v-model="username" label="Nutzername" autocomplete="username" required maxlength="40" />
            <v-text-field v-model="password" label="Passwort" type="password" autocomplete="current-password" required maxlength="200" />
            <v-btn block color="primary" size="large" type="submit" :loading="busy">Anmelden</v-btn>
          </v-form><p class="muted mt-6 text-body-2">Noch kein Account? Dein Admin legt einen für dich an.</p>
        </v-card>
      </section>
    </v-main>
    <footer><span>Made for the group chat.</span><span>MOTW · 1 Stimme &nbsp; / &nbsp; MOTM · 3 Stimmen</span></footer>
    <v-snackbar :model-value="!!message" color="error" :timeout="6000" @update:model-value="message = ''">{{ message }}<template #actions><v-btn variant="text" @click="message = ''">Schließen</v-btn></template></v-snackbar>
    <v-dialog v-model="adminOpen" max-width="720" scrollable>
      <v-card title="Team verwalten">
        <v-card-text>
          <p class="muted mb-4">Rollen sind kombinierbar. Nur Member dürfen hochladen und voten, nur Memeleads verwalten Votings.</p>
          <v-list bg-color="transparent"><v-list-item v-for="user in users" :key="user.id" :title="user.username" :subtitle="user.roles.join(' · ')"><template #append><v-btn variant="text" @click="edit(user)">Bearbeiten</v-btn></template></v-list-item></v-list>
          <v-divider class="my-5" /><h3 class="mb-4">{{ editing ? 'Nutzer bearbeiten' : 'Neuer Nutzer' }}</h3>
          <v-form @submit.prevent="saveUser">
            <v-text-field v-model="newName" label="Nutzername" :disabled="!!editing" required minlength="2" maxlength="40" autocomplete="off" />
            <v-text-field v-model="newPassword" :label="editing ? 'Neues Passwort (optional)' : 'Passwort (mind. 12 Zeichen)'" type="password" :required="!editing" minlength="12" maxlength="200" autocomplete="new-password" />
            <v-select v-model="newRoles" label="Rollen" :items="roleItems" multiple chips />
            <v-btn color="primary" type="submit" :loading="busy">Speichern</v-btn><v-btn v-if="editing" class="ml-2" variant="text" @click="reset">Abbrechen</v-btn>
          </v-form>
        </v-card-text><v-card-actions><v-spacer /><v-btn @click="adminOpen = false">Schließen</v-btn></v-card-actions>
      </v-card>
    </v-dialog>
  </v-app>
</template>
