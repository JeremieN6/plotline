import test from 'node:test';
import assert from 'node:assert/strict';

import {
  askBrollIdeaChat, buildIdeaChatSystemPrompt, buildIdeaChatUserMessage, normalizeIdeaChatHistory, parseIdeaChatAnswer,
} from '../server/utils/brollIdeaChat.js';

test('parseIdeaChatAnswer : sort les idees des balises, garde le texte lisible sans balise', () => {
  const raw = 'Voici deux pistes.\n<idee>Ma routine du dimanche : trois gestes, un message.</idee>\nEt une autre :\n<idee>Pourquoi je ne publie plus le lundi.</idee>';
  const { text, ideas } = parseIdeaChatAnswer(raw);
  assert.deepEqual(ideas, ['Ma routine du dimanche : trois gestes, un message.', 'Pourquoi je ne publie plus le lundi.']);
  assert.ok(!text.includes('<idee>') && !text.includes('Ma routine du dimanche') && text.includes('Voici deux pistes'));
});

test('parseIdeaChatAnswer : ignore les idees vides, en double ou plus longues que le champ', () => {
  const long = 'x'.repeat(1501);
  const { ideas } = parseIdeaChatAnswer(`<idee> </idee><idee>A</idee><idee>A</idee><idee>${long}</idee>`);
  assert.deepEqual(ideas, ['A']);
});

test('historique : 8 messages au plus, roles valides, texte borne', () => {
  const history = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `m${i}` }));
  history.push({ role: 'system', content: 'x' }, { role: 'user', content: '   ' }, null);
  const out = normalizeIdeaChatHistory(history);
  assert.equal(out.length, 8);
  assert.ok(out.every((item) => item.role === 'user' || item.role === 'assistant'));
});

test('prompt : connait les limites du format B-roll et la balise <idee>', () => {
  const withFace = buildIdeaChatSystemPrompt({ hasFaceRef: true });
  assert.match(withFace, /<idee>/);
  assert.match(withFace, /3 plans parles au plus/);
  assert.match(withFace, /voix off/);
  const noFace = buildIdeaChatSystemPrompt({ hasFaceRef: false });
  assert.match(noFace, /ne comportera que des plans image/);
  assert.doesNotMatch(noFace, /plans parles au plus/);
});

test('message : signale un champ vide, ou reprend ce qui y est ecrit', () => {
  assert.match(buildIdeaChatUserMessage({ message: 'aide-moi' }), /champ « Ton idee » est vide/);
  assert.match(buildIdeaChatUserMessage({ message: 'aide-moi', currentIdea: 'ma routine' }), /ma routine/);
});

test('askBrollIdeaChat : un appel texte, historique transmis, idees extraites ; message vide refuse', async () => {
  let request;
  const createMessage = async (req) => { request = req; return { content: [{ type: 'text', text: 'Piste :\n<idee>Idee finale.</idee>' }] }; };
  const out = await askBrollIdeaChat({
    message: 'je ne sais pas', history: [{ role: 'user', content: 'salut' }, { role: 'assistant', content: 'bonjour' }], createMessage,
  });
  assert.deepEqual(out.ideas, ['Idee finale.']);
  assert.ok(!out.answer.includes('<idee>'));
  assert.equal(request.messages.length, 3);
  assert.equal(request.messages.at(-1).role, 'user');
  await assert.rejects(() => askBrollIdeaChat({ message: '  ', createMessage }), /vide/i);
  await assert.rejects(() => askBrollIdeaChat({ message: 'x', createMessage: async () => ({ content: [] }) }), /vide/i);
});

test('parseIdeaChatAnswer : retire les asterisques de mise en forme, dans le texte comme dans les idees', () => {
  const { text, ideas } = parseIdeaChatAnswer('**1. Le piege**\nUne phrase.\n<idee>Idee **forte** ici.</idee>');
  assert.ok(!text.includes('*'));
  assert.deepEqual(ideas, ['Idee forte ici.']);
});

test('prompt : interdit d inventer une anecdote et le markdown, et de redemander en boucle', () => {
  const prompt = buildIdeaChatSystemPrompt({ hasFaceRef: true });
  assert.match(prompt, /N invente JAMAIS d anecdote/);
  assert.match(prompt, /pas de markdown/);
  assert.match(prompt, /JAMAIS deux tours de questions/);
});
