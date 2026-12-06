import '@testing-library/jest-dom';
import 'fake-indexeddb/auto';

// Polyfill Blob/File arrayBuffer & text if needed in jsdom
if (typeof File !== 'undefined' && !File.prototype.arrayBuffer) {
  File.prototype.arrayBuffer = function () {
    return new Response(this).arrayBuffer();
  };
}
