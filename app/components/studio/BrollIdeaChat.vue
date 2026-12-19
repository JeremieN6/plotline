<template>
  <UiDrawer :open="open" title="Trouver une idée avec Claude" description="Il discute avec toi, il ne génère rien" @update:open="$emit('update:open', $event)">
    <div class="space-y-4">
      <p v-if="!messages.length" class="text-sm leading-6 text-ui-ink-2">
        Tu ne sais pas quoi faire ? Dis-lui ce qui te passe par la tête, même en vrac, ou demande-lui de te poser des questions. Quand une idée te plaît, « Utiliser cette idée » l’écrit dans le champ.
        Rien n’est généré ni envoyé tant que tu n’as pas lancé le plan.
      </p>

      <div v-if="!messages.length" class="flex flex-wrap gap-2">
        <button
          v-for="suggestion in SUGGESTIONS"
          :key="suggestion"
          type="button"
          class="rounded-full border border-ui-line-input bg-ui-surface px-3 py-1.5 text-left text-xs text-ui-ink-2 transition-colors hover:bg-ui-subtle focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
          @click="send(suggestion)"
        >
          {{ suggestion }}
        </button>
      </div>

      <ol v-if="messages.length" class="space-y-3" aria-live="polite">
        <li v-for="(message, index) in messages" :key="index" :class="message.role === 'user' ? 'flex justify-end' : ''">
          <div
            class="max-w-[94%] space-y-3 rounded-ui-card px-3 py-2 text-sm leading-6"
            :class="message.role === 'user' ? 'bg-ui-accent-soft text-ui-accent-ink' : 'border border-ui-line bg-ui-surface text-ui-ink'"
          >
            <p class="whitespace-pre-line">{{ message.content }}</p>
            <div v-for="(idea, ideaIndex) in message.ideas || []" :key="ideaIndex" class="space-y-2 rounded-ui-control border border-ui-line bg-ui-subtle p-2">
              <p class="whitespace-pre-line text-xs leading-5 text-ui-ink-2">{{ idea }}</p>
              <UiButton size="sm" variant="secondary" @click="$emit('use', idea)">Utiliser cette idée</UiButton>
            </div>
          </div>
        </li>
        <li v-if="loading" class="text-xs text-ui-ink-muted">Claude réfléchit…</li>
      </ol>

      <UiAlert v-if="error" title="Pas de réponse">{{ error }}</UiAlert>
    </div>

    <template #footer>
      <div class="space-y-2">
        <UiTextarea
          id="broll-idea-chat-message"
          v-model="draft"
          :rows="3"
          :maxlength="MAX_MESSAGE"
          placeholder="Ex. : je veux parler de ma routine mais je ne sais pas par où commencer."
          @keydown.ctrl.enter.prevent="send()"
          @keydown.meta.enter.prevent="send()"
        />
        <div class="flex items-center justify-between gap-2">
          <UiButton v-if="messages.length" variant="ghost" size="sm" :disabled="loading" @click="reset">Nouvelle discussion</UiButton>
          <span v-else />
          <UiButton variant="dark" size="sm" :loading="loading" :disabled="!draft.trim()" @click="send()">Envoyer</UiButton>
        </div>
      </div>
    </template>
  </UiDrawer>
</template>

<script setup>
import { ref } from 'vue'

const props = defineProps({
  // Contexte envoyé à chaque message (persona choisie, texte déjà écrit dans le champ), évalué à l'envoi.
  buildBody: { type: Function, required: true },
  open: { type: Boolean, default: false },
})
defineEmits(['use', 'update:open'])

const SUGGESTIONS = [
  'Je ne sais pas quoi faire comme vidéo, pose-moi des questions.',
  'Propose-moi 3 idées de vidéos pour cette persona.',
  'J’ai une idée floue, aide-moi à la rendre nette.',
]
const MAX_MESSAGE = 1500

const messages = ref([])
const draft = ref('')
const loading = ref(false)
const error = ref('')

async function send(text) {
  const message = String(text ?? draft.value).trim()
  if (!message || loading.value) return
  error.value = ''
  loading.value = true
  const history = messages.value.map(({ role, content }) => ({ role, content }))
  messages.value = [...messages.value, { role: 'user', content: message }]
  draft.value = ''
  try {
    const result = await $fetch('/api/broll/idea-chat', { method: 'POST', body: { ...props.buildBody(), message, history } })
    messages.value = [...messages.value, { role: 'assistant', content: result.answer, ideas: result.ideas || [] }]
  } catch (err) {
    error.value = err?.data?.statusMessage || err?.statusMessage || 'Claude n’a pas pu répondre.'
    // On rend le message pour pouvoir le renvoyer.
    messages.value = messages.value.slice(0, -1)
    draft.value = message
  } finally {
    loading.value = false
  }
}

function reset() {
  messages.value = []
  error.value = ''
}
</script>
