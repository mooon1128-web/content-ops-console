export const wholesaleReviewRoles = Object.freeze(['admin', 'finance']);
export const canReviewWholesale = role => wholesaleReviewRoles.includes(role);
export const canShipWholesale = role => ['admin', 'warehouse'].includes(role);
export const canViewWholesale = role => canReviewWholesale(role) || canShipWholesale(role);
