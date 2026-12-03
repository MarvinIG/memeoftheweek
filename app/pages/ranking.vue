<script setup lang="ts">
const { data } = useGame()
const sort = ref<'votes' | 'motw' | 'motm'>('votes')
const board = computed(() => {
  const grouped = new Map<string, { author: string; votes: number; motw: number; motm: number; memes: number }>()
  for (const meme of (data.value?.memes || []).filter(m => m.ranked)) {
    if (!meme.author) continue
    const row = grouped.get(meme.author) || { author: meme.author, votes: 0, motw: 0, motm: 0, memes: 0 }
    row.votes += meme.votes; row.motw += meme.motw; row.motm += meme.motm; row.memes++
    grouped.set(meme.author, row)
  }
  return [...grouped.values()].sort((a,b) => b[sort.value] - a[sort.value] || a.author.localeCompare(b.author, 'de')).map((row, i, all) => ({ ...row, rank: 1 + all.filter(other => other[sort.value] > row[sort.value]).length }))
})
const champions = computed(() => [...(data.value?.memes || [])].filter(m => m.ranked && !!m.author && (m.motw || m.motm)).sort((a,b) => b.motm - a.motm || b.motw - a.motw || b.votes - a.votes).slice(0, 6))
</script>

<template>
  <div v-if="data">
    <div class="page-heading"><div><span class="eyebrow">EHRE, WEM EHRE GEBÜHRT</span><h1>Internet points.<br><span class="accent">Echter Ruhm.</span></h1><p class="muted">Das Team-Ranking. Abgeschlossene MOTW- und MOTM-Votings zählen.</p></div><div class="hero-badge purple"><v-icon icon="mdi-trophy-outline" size="44" /><span>Hall<br>of Fame.</span></div></div>
    <div class="section-line"><h2>Die Meme-Liga</h2><v-select v-model="sort" :items="[{ title: 'Nach Votes', value: 'votes' }, { title: 'Nach MOTW-Siegen', value: 'motw' }, { title: 'Nach MOTM-Siegen', value: 'motm' }]" label="Sortierung" hide-details density="compact" class="archive-select" /></div>
    <v-card class="mb-10 ranking-table"><v-table><thead><tr><th>Platz</th><th>Member</th><th>Memes</th><th>Votes</th><th>MOTW Wins</th><th>MOTM Wins</th></tr></thead><tbody><tr v-for="row in board" :key="row.author" :class="{ 'first-place': row.rank === 1 && row[sort] > 0 }"><td><span class="rank-number">{{ String(row.rank).padStart(2, '0') }}</span></td><td class="font-weight-bold">{{ row.author }} <v-icon v-if="row.rank === 1 && row[sort] > 0" icon="mdi-crown-outline" color="primary" class="ml-2" /></td><td>{{ row.memes }}</td><td>{{ row.votes }}</td><td>{{ row.motw }}</td><td>{{ row.motm }}</td></tr></tbody></v-table><div v-if="!board.length" class="empty-state"><v-icon icon="mdi-podium" size="48" color="secondary" /><h3 class="mt-3">Die Liga wartet auf ihre Legenden.</h3><p class="muted mt-2">Mit dem ersten Upload geht es los.</p></div></v-card>
    <p class="muted text-body-2 mb-10">Votes = erhaltene Stimmen aus abgeschlossenen MOTW- und MOTM-Votings. Gleichstände teilen sich Platz und Siege. Votings ohne Stimmen vergeben keinen Sieg. Freie Sammlungen zählen nicht zum Ranking.</p>
    <div v-if="champions.length"><h2 class="mb-5">Die mit dem Pokal</h2><div class="meme-grid"><v-card v-for="meme in champions" :key="meme.id"><MemeImage :image="meme.image" :title="meme.title" :author="meme.author" /><div class="pa-5"><p class="muted text-body-2">{{ meme.author }}</p><h3 class="my-2">{{ meme.title }}</h3><v-chip v-if="meme.motw" color="primary" size="small" prepend-icon="mdi-trophy-outline" class="mr-2">{{ meme.motw }} MOTW</v-chip><v-chip v-if="meme.motm" color="secondary" size="small" prepend-icon="mdi-crown-outline">{{ meme.motm }} MOTM</v-chip></div></v-card></div></div>
  </div>
</template>
