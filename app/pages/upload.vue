<script setup lang="ts">
const { data, busy, message, action, load } = useGame()
await load()
const title = ref(''), file = ref<File | null>(null), top = ref(''), bottom = ref(''), submittedCollection = ref<number | null>(null), collectionId = ref<number | null>(null)
const collection = computed(() => data.value?.collections.find(c => c.id === collectionId.value))
const submitted = computed(() => !!submittedCollection.value && submittedCollection.value === collectionId.value)
const choices = computed(() => (data.value?.collections || []).filter(c => c.status === 'collecting').map(c => ({ title: `${c.title} · ${c.kind === 'weekly' ? c.week : 'freie Sammlung'}${c.canUpload ? '' : ' · bereits eingereicht oder gesperrt'}`, value: c.id })))
const preview = ref(''), canvas = ref<HTMLCanvasElement | null>(null)
let source: HTMLImageElement | null = null, version = 0
const eligible = computed(() => collection.value?.canUpload && !submitted.value)
async function readImage() {
  const current = ++version
  source = null; preview.value = ''
  if (!file.value) return
  if (file.value.size > 6 * 1024 * 1024) { message.value = 'Das Bild darf maximal 6 MB groß sein.'; file.value = null; return }
  const url = URL.createObjectURL(file.value)
  const img = new Image()
  img.onload = async () => {
    URL.revokeObjectURL(url)
    if (current !== version) return
    if (img.naturalWidth * img.naturalHeight > 16000000) { message.value = 'Bitte ein Bild mit maximal 16 Megapixeln wählen.'; file.value = null; return }
    source = img; preview.value = 'ready'; await nextTick(); draw()
  }
  img.onerror = () => { URL.revokeObjectURL(url); if (current === version) { message.value = 'Das Bild konnte nicht gelesen werden.'; file.value = null } }
  img.src = url
}
watch(file, readImage)
watch([top, bottom], draw)
function draw() {
  const el = canvas.value
  if (!source || !el) return
  const scale = Math.min(1, 1600 / Math.max(source.width, source.height))
  el.width = Math.round(source.width * scale); el.height = Math.round(source.height * scale)
  const ctx = el.getContext('2d')!
  ctx.drawImage(source, 0, 0, el.width, el.height)
  ctx.textAlign = 'center'; ctx.lineJoin = 'round'
  for (const [caption, isTop] of [[top.value, true], [bottom.value, false]] as const) {
    let size = Math.max(12, Math.round(el.width / 13))
    const text = caption.toUpperCase()
    ctx.font = `900 ${size}px Impact, sans-serif`
    while (ctx.measureText(text).width > el.width * .92 && size > 8) ctx.font = `900 ${--size}px Impact, sans-serif`
    ctx.textBaseline = isTop ? 'top' : 'bottom'; ctx.lineWidth = Math.max(2, size / 13)
    const y = isTop ? el.height * .04 : el.height * .96
    ctx.strokeStyle = '#000'; ctx.fillStyle = '#fff'
    ctx.strokeText(text, el.width / 2, y); ctx.fillText(text, el.width / 2, y)
  }
}
async function upload() {
  if (!canvas.value || !file.value || !collection.value?.canUpload) return
  const targetCollection = collection.value.id
  const blob = await new Promise<Blob | null>(resolve => canvas.value!.toBlob(resolve, 'image/webp', .9))
  if (!blob) { message.value = 'Bild konnte nicht erstellt werden.'; return }
  const body = new FormData(); body.append('title', title.value.trim()); body.append('collectionId', String(targetCollection)); body.append('image', blob, 'meme.webp')
  if (await action('memes', body)) { submittedCollection.value = targetCollection; title.value = ''; file.value = null; top.value = ''; bottom.value = '' }
}
</script>

<template>
  <div v-if="data">
    <div class="page-heading"><div><span class="eyebrow">DEIN BEITRAG ZUR MEME-KULTUR</span><h1>Einreichen.<br><span class="accent">Ruhm ernten.</span></h1><p class="muted">Wähle deine Sammelphase. Ein Meme pro Member und Phase.</p></div><div class="hero-badge purple"><v-icon icon="mdi-tray-arrow-up" size="44" /><span>{{ collection?.week || 'Dein Meme.' }}<br>Dein Moment.</span></div></div>
    <v-alert v-if="submitted" type="success" variant="tonal" class="mb-6">Dein Meme ist im Rennen. Viel Glück! <NuxtLink to="/">Zu den Contendern</NuxtLink></v-alert>
    <v-alert v-else-if="collection && !eligible" type="info" variant="tonal" class="mb-6">{{ !data.user.roles.includes('member') ? 'Du benötigst die Member-Rolle zum Einreichen.' : 'Du hast für diese Sammelphase bereits eingereicht oder sie nimmt keine Beiträge mehr an. Wähle eine andere offene Phase.' }}</v-alert>
    <div class="upload-grid">
      <v-card class="pa-6 pa-md-8"><h2 class="mb-2">{{ collection ? `Dein Contender für ${collection.title}` : 'Dein Contender' }}</h2><p class="muted mb-6">Fertiges Meme hochladen oder dein Bild hier beschriften.</p>
        <v-form @submit.prevent="upload">
          <v-select v-model="collectionId" label="Sammelphase auswählen (Pflicht)" :items="choices" :rules="[v => !!v || 'Bitte eine Sammelphase auswählen.']" required />
          <v-alert v-if="collection?.kind === 'free'" color="secondary" variant="tonal" class="mb-5">Freie Sammlung: Beiträge und Stimmen zählen nicht zum Ranking.</v-alert>
          <p v-if="!choices.length" class="muted mb-5">Aktuell ist keine Sammelphase offen. Dein Memelead kann eine neue Phase anlegen.</p>
          <v-text-field v-model="title" label="Titel des Memes" counter="100" maxlength="100" required :disabled="!eligible" />
          <v-file-input v-model="file" label="Bild auswählen" accept="image/png,image/jpeg,image/webp" prepend-icon="mdi-image-plus-outline" :disabled="!eligible" show-size required hint="PNG, JPG oder WebP · maximal 6 MB und 16 Megapixel" persistent-hint />
          <v-divider class="my-7" /><p class="eyebrow mb-4">OPTIONAL: MACH EIN MEME DRAUS</p>
          <v-text-field v-model="top" label="Text oben" maxlength="100" :disabled="!eligible" />
          <v-text-field v-model="bottom" label="Text unten" maxlength="100" :disabled="!eligible" />
          <v-btn block color="primary" size="large" type="submit" :loading="busy" :disabled="!eligible || !preview || !title.trim()">Ins Rennen schicken</v-btn>
          <p class="muted text-body-2 mt-4">Nach dem Einreichen ist dein Platz für diese Sammelphase vergeben. Der Upload lässt sich nicht ersetzen.</p>
        </v-form>
      </v-card>
      <div><div class="section-line"><h2>Die Vorschau</h2><span class="eyebrow">LIVE</span></div><div class="upload-preview"><canvas v-if="preview" ref="canvas" aria-label="Vorschau deines Memes" /><div v-else class="empty-state"><v-icon icon="mdi-image-outline" size="64" color="secondary" /><p class="muted mt-4">Dein zukünftiges Meisterwerk<br>erscheint hier.</p></div></div><p class="muted text-body-2 mt-4">Nur Bilder hochladen, die du mit eurem Team teilen darfst.</p></div>
    </div>
  </div>
</template>
