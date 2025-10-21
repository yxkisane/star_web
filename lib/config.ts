// Single source of truth: BACKEND_ORIGIN (public) and optional FRONTEND_ORIGIN for runtime hints.
// Developer sets NEXT_PUBLIC_BACKEND_URL (preferred) or BACKEND_ORIGIN.
export const BACKEND_ORIGIN =
	process.env.NEXT_PUBLIC_BACKEND_URL ||
	process.env.BACKEND_ORIGIN ||
	process.env.BACKEND_URL ||
	'http://127.0.0.1:5000';

export const FRONTEND_ORIGIN =
	process.env.NEXT_PUBLIC_FRONTEND_URL ||
	process.env.FRONTEND_ORIGIN ||
	(typeof window !== 'undefined' ? window.location.origin : undefined);

export const API_BASE = BACKEND_ORIGIN; // raw backend base (no extra /api prefix in current backend)
// If later introducing versioned API prefix, change here only.
export const API_BASE_WITH_API = `${BACKEND_ORIGIN}/api`; // kept for backward compatibility where used
