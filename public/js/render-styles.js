import { FLEXFIT_PROJECTS, STYLES, STYLE_EN, STYLE_DETAIL } from './data.js';

const profiles = {
  'Mid-Century Modern': {
    desc: 'Đồ gỗ chân vát, sofa thấp, đường nét hình học và điểm nhấn cam đất.',
    colors: ['#ede0ca', '#814c30', '#b64e28', '#565d38'],
    materials: ['Gỗ óc chó', 'Da nâu', 'Đồng thau'],
  },
  'Wabi-sabi': {
    desc: 'Hình khối hữu cơ bất đối xứng, bề mặt mộc tự nhiên, ánh sáng dịu.',
    colors: ['#eee8da', '#cdbcaa', '#96816e', '#65594d'],
    materials: ['Vữa khoáng', 'Gỗ thô', 'Vải lanh', 'Gốm mộc'],
  },
  Farmhouse: {
    desc: 'Không gian đồng quê ấm áp, dầm gỗ lộ, tủ cánh khung và màu kem.',
    colors: ['#f6f0e5', '#c4a685', '#82634a', '#788273'],
    materials: ['Gỗ sồi', 'Vải cotton', 'Sắt sơn đen'],
  },
};

// Keep the shared home fact in the quiz vocabulary.
export const renderStyles = FLEXFIT_PROJECTS.map(project => ({
  ...project, primary: Object.keys(project.styles).find(key => project.styles[key] === 2),
}));

export function renderStyleFields(value, portrait) {
  const project = renderStyles.find(p => p.primary === value || p.caption === value)
    || renderStyles.find(p => p.primary === portrait?.primary);
  const style = project?.caption || '';
  const profile = profiles[style] || STYLES[style];
  const detail = STYLE_DETAIL[style];
  const match = portrait?.primary === style ? portrait : null;
  return {
    style, styleEn: STYLE_EN[style] || style, styleDesc: profile?.desc || '',
    styleDetail: detail ? [detail.lines && 'lines: ' + detail.lines, detail.decor && 'decor: ' + detail.decor,
      detail.light && 'lighting: ' + detail.light].filter(Boolean).join('; ') : '',
    colors: match?.colors || profile?.colors || [], materials: match?.materials || profile?.materials || [],
  };
}

export const renderPhotos = style => renderStyles.filter(p => p.caption === style).map(p => p.id);
