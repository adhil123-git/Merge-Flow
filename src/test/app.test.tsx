import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from '@/App';

describe('MergeFlow App UI', () => {
  it('displays unsupported browser message when File System Access API is unavailable', () => {
    // jsdom does not provide window.showDirectoryPicker or secureContext by default
    render(<App />);

    expect(screen.getByText('MergeFlow')).toBeInTheDocument();
    expect(
      screen.getByText('Unsupported Browser or Context')
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/Google Chrome/i).length
    ).toBeGreaterThan(0);
  });

  it('hides unsupported alert when running in a supported secure browser context', () => {
    Object.defineProperty(window, 'isSecureContext', {
      value: true,
      configurable: true,
    });
    Object.defineProperty(window, 'showDirectoryPicker', {
      value: async () => ({}),
      configurable: true,
    });

    render(<App />);

    expect(
      screen.queryByText('Unsupported Browser or Context')
    ).not.toBeInTheDocument();
    expect(screen.getByText('1. Source Directories (FROM)')).toBeInTheDocument();
    expect(screen.getByText('2. Destination Directory (TO)')).toBeInTheDocument();
    expect(screen.getByText('3. Common Folder Mapping')).toBeInTheDocument();
    expect(screen.getByText('4. Individual File Mapping')).toBeInTheDocument();
    expect(screen.getByText('5. Merge Options')).toBeInTheDocument();
    expect(screen.getByText('6. Merge Preview')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Scan & Preview/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Merge Files/i })).toBeDisabled();
  });
});
