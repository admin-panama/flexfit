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
  return { photos, caption: project.caption, fallback: !exact };
}
