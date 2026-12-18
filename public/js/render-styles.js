import { flexfitName, FLEXFIT_PROJECTS, STYLES, STYLE_EN, STYLE_DETAIL } from './data.js';

export const renderStyles = FLEXFIT_PROJECTS.map(project => ({
  ...project, primary: project.caption,
}));

export function renderStyleFields(value, portrait) {
  const project = renderStyles.find(p => p.caption === flexfitName(value))
    || renderStyles.find(p => p.caption === flexfitName(portrait?.primary));
  const style = project?.caption || '';
  const profile = STYLES[style];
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
