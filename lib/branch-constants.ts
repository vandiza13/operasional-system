export const LEGACY_BRANCH_PARAM = 'LEGACY';
export const ALL_BRANCH_PARAM = 'ALL';
export const LEGACY_BRANCH_LABEL = 'Pusat / Sebelum Multi-Branch';
export const LEGACY_BRANCH_SHORT_LABEL = 'Pusat';

export interface BranchSummary {
  id: string;
  name: string;
  isActive: boolean;
}

/**
 * Helper to sanitize a branch label for Excel download filenames.
 */
export function slugifyBranchFilename(name: string): string {
  return (
    name
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'Branch'
  );
}
