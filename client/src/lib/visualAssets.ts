/**
 * Maps equipment, category, package, or vendor text hints to curated static local artwork
 * when no external Cloudinary image URL is configured on a record.
 */
export function resolveFallbackEquipmentImage(hintText?: string | null): string {
  const hint = (hintText || '').toLowerCase();

  if (
    hint.includes('chair') ||
    hint.includes('seat') ||
    hint.includes('sofa') ||
    hint.includes('banquet')
  ) {
    return '/images/eq-chair.jpg';
  }
  if (hint.includes('table') || hint.includes('dining') || hint.includes('buffet')) {
    return '/images/eq-table.jpg';
  }
  if (
    hint.includes('light') ||
    hint.includes('chandelier') ||
    hint.includes('lamp') ||
    hint.includes('led') ||
    hint.includes('power') ||
    hint.includes('generator')
  ) {
    return '/images/eq-lighting.jpg';
  }
  if (
    hint.includes('stage') ||
    hint.includes('decor') ||
    hint.includes('mandap') ||
    hint.includes('backdrop') ||
    hint.includes('floral') ||
    hint.includes('flower')
  ) {
    return '/images/eq-stage.jpg';
  }
  if (
    hint.includes('cater') ||
    hint.includes('kitchen') ||
    hint.includes('vessel') ||
    hint.includes('handi') ||
    hint.includes('burner') ||
    hint.includes('utensil') ||
    hint.includes('chafing')
  ) {
    return '/images/eq-catering.jpg';
  }
  if (
    hint.includes('wedding') ||
    hint.includes('pandal') ||
    hint.includes('package') ||
    hint.includes('heritage')
  ) {
    return '/images/hero-pavilion.jpg';
  }
  return '/images/eq-tent.jpg';
}
