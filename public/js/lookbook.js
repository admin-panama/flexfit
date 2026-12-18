import { renderStyles } from './render-styles.js';

const counts = {
  modern: 18, 'modern-luxury': 14, 'modern-classic': 10, minimalism: 10,
  'mid-century-modern': 10, scandinavian: 6, 'wabi-sabi': 15, japandi: 19, farmhouse: 23,
};

export function lookbookFor(primary, selected = []) {
  const exact = renderStyles.find(p => p.primary === primary || p.caption === primary);
  const project = exact || selected.map(id => renderStyles.find(p => p.id === id)).find(Boolean);
  if (!project) return null;
  const key = project.file.split('/').pop().replace(/\.webp$/, '');
  const photos = Array.from({ length: counts[key] }, (_, i) => `assets/ff-lookbook/${key}/${i + 1}.webp`);
  return { key, photos, caption: project.caption, fallback: !exact };
}

// One-based Lookbook photo numbers. Missing rooms use the existing style-specific illustration.
const roomNumbers = {
  modern: [2, 1, 3],
  'modern-luxury': [1, 2, 3],
  'modern-classic': [1, 3, null],
  minimalism: [1, 2, null],
  'mid-century-modern': [1, 2, 3],
  scandinavian: [1, null, 3],
  'wabi-sabi': [1, 2, 3],
  japandi: [1, 2, 3],
  farmhouse: [1, 2, 3],
};

export function roomPhoto(album, room) {
  if (!album || album.fallback) return null;
  const slot = ['Phòng khách', 'Bếp & ăn', 'Phòng ngủ'].indexOf(room);
  const number = roomNumbers[album.key]?.[slot];
  return number ? album.photos[number - 1] : null;
}
