import test from 'node:test';
import assert from 'node:assert/strict';
import { GENERAL_IMAGE_DEFAULT_MODEL, resolveGeneralImageModel } from '../server/utils/generalImageModel.js';

test('le modele general par defaut est celui de l interrupteur', () => {
  assert.equal(resolveGeneralImageModel({}), GENERAL_IMAGE_DEFAULT_MODEL);
  assert.equal(GENERAL_IMAGE_DEFAULT_MODEL, 'gemini-nano-banana-3');
});

test('GENERAL_IMAGE_MODEL prime, et une valeur vide est ignoree', () => {
  assert.equal(resolveGeneralImageModel({ GENERAL_IMAGE_MODEL: 'gemini-3-pro-image-preview' }), 'gemini-3-pro-image-preview');
  assert.equal(resolveGeneralImageModel({ GENERAL_IMAGE_MODEL: '  ' }), GENERAL_IMAGE_DEFAULT_MODEL);
});
