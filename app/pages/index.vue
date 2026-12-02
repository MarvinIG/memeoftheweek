<script setup lang="ts">
import type { Kind } from '../../shared/types'
const { data, busy, action, load } = useGame()
await load()
const kind = ref<Kind>('MOTW'), roundId = ref(0)
const leadOpen = ref(false), period = ref(data.value?.collectionWeek || '')
const activeRound = computed(() => data.value?.rounds.find(r => r.kind === kind.value && r.status === 'open'))
const selectedRound = computed(() => roundId.value ? data.value?.rounds.find(r => r.kind === kind.value && r.id === roundId.value) : activeRound.value || (kind.value === 'MOTM' ? data.value?.rounds.find(r => r.kind === 'MOTM') : undefined))
const rounds = computed(() => data.value?.rounds.filter(r => r.kind === kind.value) || [])
const memes = computed(() => data.value?.memes.filter(m => selectedRound.value ? selectedRound.value.memeIds.includes(m.id) : kind.value === 'MOTW' ? m.week === data.value?.collectionWeek : (m.motw > 0 && m.motmMonth === data.value?.month)) || [])
const remaining = computed(() => (kind.value === 'MOTW' ? 1 : 3) - (selectedRound.value?.selected.length || 0))
watch([kind, () => data.value?.collectionWeek], () => { roundId.value = 0; period.value = (kind.value === 'MOTW' ? data.value?.collectionWeek : data.value?.month) || '' })
const closing = ref(false)
async function close() { if (activeRound.value && await action('close', { roundId: activeRound.value.id })) closing.value = false }
async function open() { if (await action('rounds', { kind: kind.value, period: period.value })) { leadOpen.value = false; roundId.value = 0 } }
</script>

<template>
  <div v-if="data">
    <div class="page-heading"><div><span class="eyebrow">Meme Hochkultur</span><h1>Wenig Kontext.<br><span class="accent">Viel Potenzial.</span></h1><p class="muted">Die Contender sind da. Du hast die Wahl.</p></div><div class="hero-badge"><v-icon icon="mdi-lightning-bolt" size="44" /><span>Let the<br>memes compete.</span></div></div>
    <div class="toolbar">
      <v-btn-toggle v-model="kind" mandatory color="primary" rounded="lg" aria-label="Voting-Typ"><v-btn value="MOTW">Meme der Woche</v-btn><v-btn value="MOTM">Meme des Monats</v-btn></v-btn-toggle>
      <v-btn v-if="data.user.roles.includes('memelead')" variant="outlined" prepend-icon="mdi-tune" @click="leadOpen = true">Voting verwalten</v-btn>
    </div>
    <v-card class="round-panel pa-5 mb-7">
      <div class="round-top"><div><v-chip :color="selectedRound?.status === 'open' ? 'primary' : 'secondary'" size="small" variant="tonal">{{ selectedRound?.status === 'open' ? 'Voting läuft' : selectedRound ? 'Voting beendet' : 'Sammelphase' }}</v-chip><h2 class="mt-3">{{ kind }} <span class="muted">/ {{ selectedRound?.period || (kind === 'MOTW' ? data.collectionWeek : data.month) }}</span></h2></div><div v-if="selectedRound?.status === 'open'" class="vote-budget"><strong>{{ remaining }}</strong><span>von {{ kind === 'MOTW' ? 1 : 3 }} Stimmen übrig</span></div><v-icon v-else :icon="selectedRound ? 'mdi-check-decagram-outline' : 'mdi-coffee-outline'" size="40" color="secondary" /></div>
      <p class="muted mt-3">{{ selectedRound?.status === 'open' ? 'Klicke auf dein Lieblingsmeme. Ein weiterer Klick nimmt deine Stimme zurück. Ergebnisse gibt es nach dem Voting.' : selectedRound ? 'Die Entscheidung ist gefallen. Bei Gleichstand gibt es gemeinsame Gewinner.' : kind === 'MOTM' ? 'Hier treten die MOTW-Gewinner an. Maßgeblich ist der Monat, in dem der Montag ihrer Kalenderwoche liegt.' : 'Lade deinen Contender hoch. Dein Memelead eröffnet anschließend das Voting.' }}</p>
    </v-card>
    <v-alert v-if="kind === 'MOTW' && selectedRound?.status === 'closed'" variant="tonal" color="primary" class="mb-6">Die Sammelrunde für {{ data.collectionWeek }} ist geöffnet. <NuxtLink to="/upload">Nächsten Contender einreichen</NuxtLink></v-alert>
    <div class="section-line"><h2>{{ selectedRound?.status === 'closed' ? 'Die Ergebnisse' : 'Die Contender' }} <span class="muted">({{ memes.length }})</span></h2><v-select v-if="rounds.length" v-model="roundId" :items="[{ title: kind === 'MOTW' ? `Aktuell · ${activeRound?.period || data.collectionWeek}` : 'Aktuelles Monatsvoting', value: 0 }, ...rounds.map(r => ({ title: `${r.period} · ${r.status === 'open' ? 'offen' : 'beendet'}`, value: r.id }))]" label="Voting-Archiv" hide-details density="compact" class="archive-select" /></div>
    <div v-if="!memes.length" class="empty-state"><v-icon icon="mdi-image-multiple-outline" size="52" color="secondary" /><h2 class="mt-4">{{ kind === 'MOTM' ? 'Die Wochensieger fehlen noch.' : 'Hier fehlt dein Humor.' }}</h2><p class="muted my-3">{{ kind === 'MOTM' ? 'MOTW-Gewinner qualifizieren sich für den Monat ihres Wochenbeginns (Montag).' : 'Noch keine Memes in diesem Zeitraum.' }}</p><v-btn v-if="kind === 'MOTW'" to="/upload" color="primary">Ersten Contender einreichen</v-btn></div>
    <div class="meme-grid">
      <v-card v-for="meme in memes" :key="meme.id" class="meme-card" :class="{ 'is-selected': selectedRound?.selected.includes(meme.id) }">
        <div class="meme-image"><img :src="`/media/${meme.image}`" :alt="meme.title" loading="lazy"><v-chip v-if="selectedRound?.winners.includes(meme.id)" color="primary" variant="flat" class="winner-chip" prepend-icon="mdi-trophy">{{ kind }} Winner</v-chip></div>
        <div class="pa-5"><p class="muted text-body-2 mb-1">{{ meme.author }} · {{ meme.week }}</p><h3>{{ meme.title }}</h3>
          <v-btn v-if="selectedRound?.status === 'open'" class="mt-4" block :color="selectedRound.selected.includes(meme.id) ? 'primary' : undefined" :variant="selectedRound.selected.includes(meme.id) ? 'flat' : 'outlined'" :prepend-icon="selectedRound.selected.includes(meme.id) ? 'mdi-check' : 'mdi-thumb-up-outline'" :disabled="busy || !data.user.roles.includes('member') || (!remaining && !selectedRound.selected.includes(meme.id))" @click="action('vote', { roundId: selectedRound.id, memeId: meme.id })">{{ selectedRound.selected.includes(meme.id) ? 'Deine Stimme' : 'Dafür stimmen' }}</v-btn>
          <p v-else-if="selectedRound" class="result-count mt-4"><v-icon icon="mdi-thumb-up-outline" size="18" /> {{ selectedRound.counts[meme.id] || 0 }} Stimmen</p>
        </div>
      </v-card>
    </div>
    <v-dialog v-model="leadOpen" max-width="520"><v-card title="Voting verwalten"><v-card-text><p class="muted mb-5">{{ kind }}: {{ kind === 'MOTW' ? 'Eine Stimme' : 'Drei Stimmen für unterschiedliche Memes' }} pro Member. {{ kind === 'MOTW' ? 'Alle Memes der Kalenderwoche nehmen teil.' : 'Nur Gewinner abgeschlossener MOTW-Votings nehmen teil, einschließlich gemeinsamer Sieger. Für den Zielmonat zählt der Montag der jeweiligen Woche. Alle Wochenvotings mit vorhandenen Memes müssen zuvor beendet sein.' }} Mit dem Start werden die Kandidaten fixiert.</p><template v-if="rounds.some(r => r.status === 'open')"><v-alert type="info" variant="tonal" class="mb-4">Ein {{ kind }}-Voting läuft bereits.</v-alert><v-btn v-if="activeRound" color="primary" @click="closing = true">Voting beenden</v-btn></template><v-form v-else @submit.prevent="open"><v-text-field v-model="period" :label="kind === 'MOTW' ? 'Kalenderwoche (z. B. 2026-W49)' : 'Monat (z. B. 2026-12)'" required /><p class="muted mb-5 text-body-2">Ein Zeitraum kann nur einmal ausgewertet werden. Nach dem Start stehen die Kandidaten fest. Beim Monatsvoting gilt für zugehörige Wochen der Monat ihres Montags.</p><v-btn type="submit" color="primary" :loading="busy">{{ kind }} eröffnen</v-btn></v-form></v-card-text><v-card-actions><v-spacer /><v-btn @click="leadOpen = false">Schließen</v-btn></v-card-actions></v-card></v-dialog>
    <v-dialog v-model="closing" max-width="460"><v-card title="Voting endgültig beenden?"><v-card-text>Stimmen werden gezählt und Siege vergeben. {{ kind === 'MOTW' ? 'Danach beginnt die Sammlung für die nächste Woche.' : '' }} Dieses Voting kann danach nicht erneut geöffnet werden.</v-card-text><v-card-actions><v-btn @click="closing = false">Abbrechen</v-btn><v-spacer /><v-btn color="primary" :loading="busy" @click="close">Beenden</v-btn></v-card-actions></v-card></v-dialog>
  </div>
</template>
