// Older Pro saves wrote both profile keys even when the portfolio was deliberately empty.
export function hasSavedPortfolio(p) {
  return p.source === 'pro' || p.portfolio?.length > 0 || p.profile?.portfolioSaved === true ||
    (Object.hasOwn(p.profile || {}, 'strengths') && Object.hasOwn(p.profile || {}, 'intro'));
}
