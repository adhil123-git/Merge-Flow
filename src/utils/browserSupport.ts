import type { BrowserCompatibilityResult } from '@/types/mergeflow';

export function checkBrowserCompatibility(): BrowserCompatibilityResult {
  const isSecureContext =
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;
  const hasDirectoryPicker =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      'function';
  const hasWebCrypto =
    typeof crypto !== 'undefined' &&
    typeof crypto.subtle !== 'undefined' &&
    typeof crypto.subtle.digest === 'function';
  const hasIndexedDB = typeof indexedDB !== 'undefined';

  const reasons: string[] = [];

  if (!isSecureContext) {
    reasons.push(
      'Application must be served over HTTPS or localhost to access local directories.'
    );
  }
  if (!hasDirectoryPicker) {
    reasons.push(
      'This browser does not support the File System Access API (window.showDirectoryPicker). Please use desktop Google Chrome or Microsoft Edge.'
    );
  }
  if (!hasWebCrypto) {
    reasons.push('Web Crypto API (SHA-256) is unavailable in this context.');
  }
  if (!hasIndexedDB) {
    reasons.push('IndexedDB is unavailable in this browser.');
  }

  return {
    supported: isSecureContext && hasDirectoryPicker && hasWebCrypto && hasIndexedDB,
    isSecureContext,
    hasDirectoryPicker,
    hasWebCrypto,
    hasIndexedDB,
    reasons,
  };
}
