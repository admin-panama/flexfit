import assert from 'node:assert/strict';
import { FLEXFIT_PROJECTS, PALETTES, STYLE_QUESTIONS } from '../public/js/data.js';
import { STYLE_SCORE_WEIGHTS, styleScore } from '../public/js/engines.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
assert.equal(Object.values(STYLE_SCORE_WEIGHTS).reduce((a, b) => a + b, 0), 100);

const modern = FLEXFIT_PROJECTS.find((p) => p.id === 'ff-project-modern');
const oneProject = styleScore({ photos: [modern.id] });
const threeSameProjects = styleScore({ photos: [modern.id, modern.id, modern.id] });
close(oneProject.scores['Hiện đại'], STYLE_SCORE_WEIGHTS.projects);
close(threeSameProjects.scores['Hiện đại'], STYLE_SCORE_WEIGHTS.projects);
close(threeSameProjects.scores['Đương đại'], STYLE_SCORE_WEIGHTS.projects / 2);

const feelingOnly = styleScore({ feeling: 'calm' });
close(feelingOnly.scores.Japandi, STYLE_SCORE_WEIGHTS.feeling);
close(feelingOnly.scores.Zen, STYLE_SCORE_WEIGHTS.feeling / 2);

const palette = PALETTES.find((x) => x.v === 'industrial');
assert.ok(palette);
const paletteOnly = styleScore({ palette: palette.v });
close(paletteOnly.scores['Công nghiệp'], STYLE_SCORE_WEIGHTS.palette);

const threeDistinct = styleScore({ photos: [
  'ff-project-modern', 'ff-project-wabi-sabi', 'ff-project-farmhouse',
] });
assert.ok(Math.max(...Object.values(threeDistinct.scores)) <= STYLE_SCORE_WEIGHTS.projects);
assert.ok(oneProject.why['Hiện đại'].some((x) => x.includes('hiện đại')));
console.log('✓ Style scoring balances feeling, Flexfit projects and palette; multiple photos are averaged.');
