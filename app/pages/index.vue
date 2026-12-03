<script setup lang="ts">
import type { Kind, Meme } from '../../shared/types'
const { data, busy, action, load } = useGame()
await load()
const kind = ref<Kind>('MOTW'), collectionId = ref(0), month = ref(data.value?.month || '')
const leadOpen = ref(false), creating = ref(false), closing = ref(false)
const newKind = ref<'weekly' | 'free'>('free'), newTitle = ref(''), newWeek = ref(data.value?.collectionWeek || '')
const collections = computed(() => (data.value?.collections || []).filter(c => c.kind === (kind.value === 'FREE' ? 'free' : 'weekly')).sort((a,b) => a.week && b.week ? b.week.localeCompare(a.week) : b.id-a.id))
const collection = computed(() => collections.value.find(c => c.id === collectionId.value) || (kind.value === 'MOTW' ? collections.value.find(c => c.week === data.value?.collectionWeek) : collections.value.find(c => c.status !== 'closed')) || collections.value[0])
const round = computed(() => data.value?.rounds.find(r => kind.value === 'MOTM' ? r.kind === 'MOTM' && r.period === month.value : r.collectionId === collection.value?.id))
const memes = computed(() => (data.value?.memes || []).filter(m => round.value ? round.value.memeIds.includes(m.id) : kind.value === 'MOTM' ? m.ranked && m.motw > 0 && m.motmMonth === month.value : m.collectionId === collection.value?.id))
const visibleAuthor = (meme: Meme) => round.value?.status === 'closed' ? round.value.authors[meme.id] || null : null
const remaining = computed(() => (kind.value === 'MOTM' ? 3 : 1) - (round.value?.selected.length || 0))
const periods = computed(() => {
  const previous = new Date(`${data.value?.month || '2026-01'}-01T12:00:00Z`)
  previous.setUTCMonth(previous.getUTCMonth()-1)
  return [...new Set([month.value, data.value?.month, previous.toISOString().slice(0,7), ...(data.value?.memes || []).map(m => m.motmMonth), ...(data.value?.rounds || []).filter(r => r.kind === 'MOTM').map(r => r.period)])].filter((p): p is string => !!p).sort().reverse()
})
const phaseLabel = (status: string) => status === 'collecting' ? 'Sammeln' : status === 'voting' ? 'Voting' : 'Beendet'
const heading = computed(() => kind.value === 'MOTM' ? `MOTM / ${month.value}` : collection.value?.title || 'Freie Sammlungen')
watch(kind, () => { collectionId.value = 0 })
watch(() => data.value?.collectionWeek, () => { if (kind.value === 'MOTW') collectionId.value = 0 })
async function openVoting() {
  const body = kind.value === 'FREE' ? { kind: 'FREE', collectionId: collection.value?.id } : { kind: kind.value, period: kind.value === 'MOTM' ? month.value : collection.value?.week }
  if (await action('rounds', body)) leadOpen.value = false
}
async function closeVoting() {
  const selected = round.value
  if (selected && await action('close', { roundId: selected.id })) { closing.value = false; leadOpen.value = false }
}
async function closeWithoutVoting() {
  if (collection.value && await action('collections/close', { collectionId: collection.value.id })) leadOpen.value = false
}
async function create() {
  if (await action('collections', { kind: newKind.value, title: newTitle.value, week: newWeek.value })) {
    const created = data.value?.collections.find(c => c.kind === newKind.value && (newKind.value === 'weekly' ? c.week === newWeek.value : c.title === newTitle.value.trim()))
    kind.value = newKind.value === 'free' ? 'FREE' : 'MOTW'
    await nextTick(); collectionId.value = created?.id || 0
    creating.value = false; newTitle.value = ''
  }
}
</script>

<template>
  <div v-if="data">
    <div class="page-heading"><div><span class="eyebrow">Meme Hochkultur</span><h1>Wenig Kontext.<br><span class="accent">Viel Potenzial.</span></h1><p class="muted">Die Contender sind da. Du hast die Wahl.</p></div><div class="hero-badge"><v-icon icon="mdi-lightning-bolt" size="44" /><span>Let the<br>memes compete.</span></div></div>
    <div class="toolbar">
      <v-btn-toggle v-model="kind" mandatory color="primary" rounded="lg" aria-label="Sammlungsart"><v-btn value="MOTW" aria-label="Meme der Woche"><span class="d-none d-sm-inline">Meme der Woche</span><span class="d-sm-none">MOTW</span></v-btn><v-btn value="MOTM" aria-label="Meme des Monats"><span class="d-none d-sm-inline">Meme des Monats</span><span class="d-sm-none">MOTM</span></v-btn><v-btn value="FREE" aria-label="Freie Sammlungen"><span class="d-none d-sm-inline">Freie Sammlungen</span><span class="d-sm-none">Frei</span></v-btn></v-btn-toggle>
      <div v-if="data.user.roles.includes('memelead')" class="d-flex ga-2 flex-wrap"><v-btn variant="outlined" prepend-icon="mdi-plus" @click="creating = true">Phase anlegen</v-btn><v-btn variant="outlined" prepend-icon="mdi-tune" :disabled="kind !== 'MOTM' && !collection" @click="leadOpen = true">Voting verwalten</v-btn></div>
    </div>
    <v-select v-if="kind === 'MOTM'" v-model="month" :items="periods" label="Monat auswählen · auch vergangene Monate" class="mb-3" />
    <v-select v-else-if="collections.length" :model-value="collection?.id" :items="collections.map(c => ({ title: `${c.title}${c.week ? ` · ${c.week}` : ''} · ${phaseLabel(c.status)}`, value: c.id }))" :label="kind === 'MOTW' ? 'Woche auswählen · inklusive Archiv' : 'Freie Sammelphase auswählen · inklusive Archiv'" class="mb-3" @update:model-value="collectionId = $event" />
    <v-card class="round-panel pa-5 mb-7">
      <div class="round-top"><div><v-chip :color="round?.status === 'open' ? 'primary' : 'secondary'" size="small" variant="tonal">{{ round?.status === 'open' ? 'Voting läuft' : round || collection?.status === 'closed' && kind !== 'MOTM' ? 'Beendet' : 'Sammelphase' }}</v-chip><h2 class="mt-3">{{ heading }}</h2></div><div v-if="round?.status === 'open'" class="vote-budget"><strong>{{ remaining }}</strong><span>von {{ kind === 'MOTM' ? 3 : 1 }} Stimmen übrig</span></div><v-icon v-else :icon="round ? 'mdi-check-decagram-outline' : 'mdi-coffee-outline'" size="40" color="secondary" /></div>
      <p class="muted mt-3">{{ round?.status === 'open' ? 'Ein Klick vergibt deine Stimme. Ein weiterer Klick nimmt sie zurück. Ergebnisse gibt es nach dem Voting.' : round ? 'Die Entscheidung ist gefallen. Bei Gleichstand gibt es gemeinsame Gewinner.' : kind === 'MOTM' ? 'Nur MOTW-Gewinner qualifizieren sich. Für den Zielmonat zählt der Montag ihrer Kalenderwoche. Vergangene Monate können nachträglich zur Abstimmung geöffnet werden.' : 'Wähle beim Upload diese Sammelphase. Dein Memelead eröffnet anschließend das Voting.' }}</p>
    </v-card>
    <v-alert v-if="kind === 'FREE'" color="secondary" variant="tonal" class="mb-6">Freie Sammlungen, ihre Stimmen und ihre Sieger zählen nicht zum Ranking.</v-alert>
    <div class="section-line"><h2>{{ round?.status === 'closed' ? 'Die Ergebnisse' : 'Die Contender' }} <span class="muted">({{ memes.length }})</span></h2><v-btn v-if="collection?.status === 'collecting' && kind !== 'MOTM'" to="/upload" variant="outlined">Meme einreichen</v-btn></div>
    <div v-if="!memes.length" class="empty-state"><v-icon icon="mdi-image-multiple-outline" size="52" color="secondary" /><h2 class="mt-4">{{ kind === 'MOTM' ? 'Die Wochensieger fehlen noch.' : 'Hier fehlt dein Humor.' }}</h2><p class="muted my-3">{{ kind === 'MOTM' ? 'Noch keine qualifizierten MOTW-Gewinner für diesen Monat.' : 'Noch keine Memes in dieser Sammelphase.' }}</p></div>
    <div class="meme-grid">
      <v-card v-for="meme in memes" :key="meme.id" class="meme-card" :class="{ 'is-selected': round?.selected.includes(meme.id) }">
        <MemeImage :image="meme.image" :title="meme.title" :author="visibleAuthor(meme)"><v-chip v-if="round?.winners.includes(meme.id)" color="primary" variant="flat" class="winner-chip" prepend-icon="mdi-trophy">{{ kind === 'FREE' ? 'Sammlungssieger' : `${kind} Winner` }}</v-chip></MemeImage>
        <div class="pa-5"><p class="muted text-body-2 mb-1">{{ visibleAuthor(meme) || 'Anonym' }} · {{ meme.week || meme.collectionTitle }}</p><h3>{{ meme.title }}</h3>
          <v-btn v-if="round?.status === 'open'" class="mt-4" block :color="round.selected.includes(meme.id) ? 'primary' : undefined" :variant="round.selected.includes(meme.id) ? 'flat' : 'outlined'" :prepend-icon="round.selected.includes(meme.id) ? 'mdi-check' : 'mdi-thumb-up-outline'" :disabled="busy || meme.isOwn || !data.user.roles.includes('member') || (!remaining && !round.selected.includes(meme.id))" @click="action('vote', { roundId: round.id, memeId: meme.id })">{{ meme.isOwn ? 'Eigenes Meme · keine Eigenstimme' : round.selected.includes(meme.id) ? 'Deine Stimme' : 'Dafür stimmen' }}</v-btn>
          <p v-else-if="round" class="result-count mt-4"><v-icon icon="mdi-thumb-up-outline" size="18" /> {{ round.counts[meme.id] || 0 }} Stimmen</p>
        </div>
      </v-card>
    </div>
    <v-dialog v-model="creating" max-width="520"><v-card title="Sammelphase anlegen"><v-card-text><v-form @submit.prevent="create"><v-select v-model="newKind" label="Art" :items="[{ title: 'Freie Sammlung · ohne Ranking', value: 'free' }, { title: 'Reguläre Kalenderwoche · mit Ranking', value: 'weekly' }]" /><v-text-field v-model="newTitle" label="Name der Sammelphase" required maxlength="100" /><v-text-field v-if="newKind === 'weekly'" v-model="newWeek" label="Zielwoche (z. B. 2026-W51)" required /><p class="muted mb-4">Mehrere Phasen können gleichzeitig sammeln. Ein Meme pro Member und Phase.</p><v-btn color="primary" type="submit" :loading="busy">Sammelphase öffnen</v-btn></v-form></v-card-text><v-card-actions><v-spacer /><v-btn @click="creating = false">Schließen</v-btn></v-card-actions></v-card></v-dialog>
    <v-dialog v-model="leadOpen" max-width="520"><v-card title="Voting verwalten"><v-card-text><h3 class="mb-4">{{ heading }}</h3><v-text-field v-if="kind === 'MOTM'" v-model="month" label="Zielmonat (auch vergangene Monate, z. B. 2026-11)" type="month" /><p class="muted mb-5">{{ kind === 'MOTM' ? 'Drei Stimmen pro Member. Es nehmen nur Wochensieger aus Wochen mit Montag im Zielmonat teil. Vorher müssen die zugehörigen Wochenvotings beendet sein.' : 'Eine Stimme pro Member. Der Start des Votings beendet die Sammlung für diese Phase.' }}</p><v-alert v-if="round?.status === 'closed' || kind !== 'MOTM' && collection?.status === 'closed'" variant="tonal">Diese Phase ist abgeschlossen. Die Ergebnisse bleiben im Archiv.</v-alert><v-btn v-else-if="round?.status === 'open'" color="primary" @click="closing = true">Voting beenden</v-btn><template v-else><v-btn color="primary" :loading="busy" :disabled="!memes.length" @click="openVoting">Voting eröffnen</v-btn><v-btn v-if="kind === 'FREE'" class="mt-3" variant="text" :disabled="busy" @click="closeWithoutVoting">Sammlung ohne Voting schließen</v-btn></template></v-card-text><v-card-actions><v-spacer /><v-btn @click="leadOpen = false">Schließen</v-btn></v-card-actions></v-card></v-dialog>
    <v-dialog v-model="closing" max-width="460"><v-card title="Voting endgültig beenden?"><v-card-text>Stimmen werden gezählt und Siege vergeben. {{ kind === 'MOTW' ? 'Danach beginnt die Sammlung für die nächste Woche.' : '' }} Dieses Voting kann danach nicht erneut geöffnet werden.</v-card-text><v-card-actions><v-btn @click="closing = false">Abbrechen</v-btn><v-spacer /><v-btn color="primary" :loading="busy" @click="closeVoting">Beenden</v-btn></v-card-actions></v-card></v-dialog>
  </div>
</template>
