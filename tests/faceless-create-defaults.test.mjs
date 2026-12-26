import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeCreateDefaults } from '../server/utils/facelessCreateDefaults.js'
import { mergeClientStyle, normalizeFacelessStyle } from '../server/utils/facelessStyle.js'

const saved = { voiceMode: 'clone', voiceId: 'abc123', cloneVoiceId: 'xyz789', stability: 'creative', captions: false, openingPhrase: false, freeScreens: true, freeModel: 'opus', styleSlot: 1 }

test('les defauts de l ecran Creer sont bornes et absents tant que rien n est enregistre', () => {
  assert.equal(normalizeCreateDefaults(undefined), null)
  assert.deepEqual(normalizeCreateDefaults(saved), saved)
  assert.deepEqual(normalizeCreateDefaults({ voiceMode: 'x', voiceId: '../a', stability: 'x', freeModel: 'x', styleSlot: 9 }), {
    voiceMode: 'synth', voiceId: '', cloneVoiceId: '', stability: 'natural', captions: true, openingPhrase: true, freeScreens: false, freeModel: 'sonnet', styleSlot: 0,
  })
})

test('les defauts viennent de la base seulement et survivent a l enregistrement de la DA', () => {
  assert.equal(normalizeFacelessStyle({ createDefaults: saved }).createDefaults, null)
  const stored = normalizeFacelessStyle({ createDefaults: saved }, { keepPack: true })
  assert.deepEqual(stored.createDefaults, saved)
  assert.deepEqual(mergeClientStyle(stored, { createDefaults: { voiceMode: 'own' } }).createDefaults, saved)
})
