<script setup lang="ts">
defineProps<{ image: string; title: string; author?: string | null }>()
const expanded = ref(false)
const titleId = useId()
</script>

<template>
  <v-dialog v-model="expanded" max-width="1200" :aria-labelledby="titleId" scrollable>
    <template #activator="{ props: activatorProps }">
      <div class="meme-image">
        <button v-bind="activatorProps" class="meme-open" type="button" :aria-label="`${title} groß anzeigen`">
          <img :src="`/media/${image}`" :alt="title" loading="lazy">
          <span class="meme-zoom"><v-icon icon="mdi-magnify-plus-outline" size="20" /><span class="sr-only">Vergrößern</span></span>
        </button>
        <slot />
      </div>
    </template>
    <v-card>
      <div class="d-flex align-center ga-3 pa-4"><h2 :id="titleId">{{ title }}</h2><v-spacer /><v-btn icon="mdi-close" variant="text" aria-label="Großansicht schließen" @click="expanded = false" /></div>
      <v-divider />
      <v-card-text class="pa-0"><div class="meme-large"><img :src="`/media/${image}`" :alt="title"></div></v-card-text>
      <div class="px-5 py-3 muted">{{ author ? `Eingereicht von ${author}` : 'Der Einsender wird nach dem Voting sichtbar.' }}</div>
    </v-card>
  </v-dialog>
</template>
