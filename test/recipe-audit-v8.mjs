import assert from 'node:assert/strict';
import { computeRecipeMacrosFromUsda, NUTRIENT_KEYS } from '../public/js/kitchen.js';

export function auditRecipes(recipes, usda) {
  const ids = new Set(recipes.map(r => r.recipeId));
  assert.equal(ids.size, recipes.length);
  for (let i = 1; i <= 20; i++) assert.ok(ids.has('R' + String(i).padStart(2, '0')));
  const foods = new Set(usda.rows.map(row => row[0]));
  let maxDelta = 0;
  for (const r of recipes) {
    assert.ok(r.ingredients.length && r.servings > 0);
    for (const item of r.ingredients) assert.ok(foods.has(item.fdcId), r.recipeId);
    const { perServing } = computeRecipeMacrosFromUsda(r.ingredients, usda, r.servings);
    for (const key of NUTRIENT_KEYS) {
      const actual = perServing[key], stored = r.perServing[key];
      const label = r.recipeId + ' ' + key;
      if (actual === null) assert.equal(stored, null, label);
      else {
        assert.ok(Number.isFinite(actual) && Number.isFinite(stored), label);
        const delta = Math.abs(actual - stored);
        assert.ok(delta <= 0.05, label + ' delta ' + delta);
        maxDelta = Math.max(maxDelta, delta);
      }
    }
  }
  return maxDelta;
}
