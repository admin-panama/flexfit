import assert from 'node:assert/strict';
import { FLEXFIT_PROJECTS, PALETTES, palettesFor, STYLE_QUESTIONS } from '../public/js/data.js';
import { STYLE_SCORE_WEIGHTS, styleScore } from '../public/js/engines.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
assert.equal(Object.values(STYLE_SCORE_WEIGHTS).reduce((a, b) => a + b, 0), 100);

const modern = FLEXFIT_PROJECTS.find((p) => p.id === 'ff-project-modern');
const oneProject = styleScore({ photos: [modern.id] });
const threeSameProjects = styleScore({ photos: [modern.id, modern.id, modern.id] });
close(oneProject.scores['Hiện đại'], STYLE_SCORE_WEIGHTS.projects);
close(threeSameProjects.scores['Hiện đại'], STYLE_SCORE_WEIGHTS.projects);
close(threeSameProjects.scores['Đương đại'], STYLE_SCORE_WEIGHTS.projects / 2);

assert.equal(STYLE_QUESTIONS[0].options.length, 9);
for (const [i, option] of STYLE_QUESTIONS[0].options.entries()) {
  const scores = styleScore({ feeling: option.v }).scores;
  assert.ok(existsSync('public/' + option.file));
  close(scores[Object.keys(FLEXFIT_PROJECTS[i].styles)[0]], STYLE_SCORE_WEIGHTS.feeling);
  close(scores[Object.keys(option.styles)[1]], STYLE_SCORE_WEIGHTS.feeling / 3);
}

assert.equal(PALETTES.length,18);
assert.deepEqual(palettesFor([]),[]);
for (const project of FLEXFIT_PROJECTS) {
  const options = palettesFor([project.id]);
  assert.equal(options.length,2);
  for (const option of options) {
    assert.ok(existsSync('public/' + option.file));
    assert.equal(option.colors.length,4);
    close(styleScore({palette:option.v}).scores[Object.keys(project.styles)[0]],STYLE_SCORE_WEIGHTS.palette);
  }
}
for (const count of [1,2,3]) assert.equal(palettesFor(FLEXFIT_PROJECTS.slice(0,count).map(p=>p.id)).length,2*count);
const palette = { v:'industrial' };
const paletteOnly = styleScore({ palette: palette.v });
close(paletteOnly.scores['Công nghiệp'], STYLE_SCORE_WEIGHTS.palette);

const threeDistinct = styleScore({ photos: [
  'ff-project-modern', 'ff-project-wabi-sabi', 'ff-project-farmhouse',
] });
assert.ok(Math.max(...Object.values(threeDistinct.scores)) <= STYLE_SCORE_WEIGHTS.projects);
assert.ok(oneProject.why['Hiện đại'].some((x) => x.includes('hiện đại')));
console.log('✓ Style scoring balances feeling, Flexfit projects and palette; multiple photos are averaged.');

import { renderStyles, renderStyleFields, renderPhotos } from '../public/js/render-styles.js';
import { existsSync } from 'node:fs';
assert.equal(new Set(renderStyles.map(p => p.primary)).size, 9);
for (const project of renderStyles) {
  assert.ok(project.primary && existsSync('public/' + project.file));
  const fields = renderStyleFields(project.primary, { primary: 'unrelated', colors: ['old'] });
  assert.equal(fields.style, project.caption);
  assert.ok(fields.styleEn && fields.styleDesc && fields.materials.length && fields.colors.length);
  assert.ok(!fields.colors.includes('old'));
  assert.deepEqual(renderPhotos(fields.style), [project.id]);
  assert.equal(renderStyleFields(null, { primary: project.primary }).style, project.caption);
}
assert.equal(renderStyleFields(null, null).style, '');

import { lookbookFor } from '../public/js/lookbook.js';
const galleryFiles = new Set();
for (const p of renderStyles) {
  const album = lookbookFor(p.primary, ['ff-project-modern']);
  assert.equal(album.caption, p.caption);
  assert.equal(album.fallback, false);
  assert.ok(album.photos.length >= 3);
  for (const file of album.photos) {
    assert.ok(existsSync('public/' + file));
    galleryFiles.add(file);
  }
}
assert.equal(galleryFiles.size, 125);
import { stylePortrait } from '../public/js/engines.js';
for (const project of FLEXFIT_PROJECTS) {
  for (const feeling of STYLE_QUESTIONS[0].options) for (const palette of PALETTES) {
    const result = stylePortrait({ photos: [project.id], feeling: feeling.v, palette: palette.v }, {});
    assert.equal(result.primary, project.caption);
    assert.equal(result.secondary, null);
    assert.equal(lookbookFor(result.primary).caption, project.caption);
    assert.equal(result.rooms.length, 3);
  }
}
const farmhouse = { photos: ['ff-project-farmhouse'] };
assert.equal(stylePortrait(farmhouse, {}, {primary:'Mộc mạc'}).primary, 'Farmhouse');
assert.equal(stylePortrait(farmhouse, {}, {primary:'Japandi'}).primary, 'Japandi');
const blend = stylePortrait({photos:['ff-project-wabi-sabi','ff-project-farmhouse'], feeling:'scandinavian'}, {});
assert.ok(['Farmhouse','Wabi-sabi'].includes(blend.primary));
assert.equal(lookbookFor('Vintage', ['ff-project-modern']).fallback, true);
assert.equal(lookbookFor('Vintage', []), null);

import { roomPhoto } from '../public/js/lookbook.js';
import { INSPIRATION, STYLE_DETAIL } from '../public/js/data.js';
for (const {caption} of FLEXFIT_PROJECTS) {
  const album = lookbookFor(caption);
  const files = STYLE_DETAIL[caption].rooms.map(room =>
    roomPhoto(album, room.room) || INSPIRATION.find(p => p.id === room.photo)?.file);
  assert.equal(new Set(files).size, 3);
  for (const file of files) assert.ok(file && existsSync('public/' + file));
}
assert.equal(roomPhoto(lookbookFor('Farmhouse'), 'Bếp & ăn'), 'assets/ff-lookbook/farmhouse/2.webp');
