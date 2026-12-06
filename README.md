# MergeFlow — Multi-Source Web File Merger

MergeFlow is a lightweight, modern, 100% frontend-only web application for merging files from multiple local source directories (`FROM`) into a single local destination directory (`TO`) directly inside your browser.

All file reading, SHA-256 checksum comparison, backups, and file replacements happen locally on your machine using the browser's native **File System Access API**. No files or directory contents are ever uploaded to a server.

## Features

- **Multiple Source Directories (`FROM`)**: Add, browse, drag-and-drop, enable/disable, rename, refresh, change, and reorder source folders (last source in order takes priority on conflicts).
- **Single Destination Directory (`TO`)**: Select any local folder with read/write permission.
- **Common Folder Mapping**: Map identical or differently named folders (e.g. `data_set` -> `dataset`) across every source directory while preserving nested folder structures. Includes **Auto Map** for detected subfolders.
- **Missing Folder Handling**: Automatically skips mapped folders that do not exist in a given source without failing or creating empty destination directories.
- **Individual File Mapping**: Map source-specific files (e.g. `manifest.json` -> `coremanifest.json`, `r4mttmanifest.json`) linked to stable source IDs.
- **Content Comparison via Web Crypto API**: Size pre-check followed by SHA-256 checksum comparison (offloaded to a Web Worker when available) to skip identical files and replace only modified files.
- **Scan & Preview**: Virtualized preview table supporting thousands of files, search by filename/path/UUID, filters, conflict detection warnings, item-level checkboxes, and side-by-side text/JSON diff comparison.
- **Safe Merge & Backups**: Timestamped backup folders (`Merge_YYYYMMDD_HHmmss`) created before replacing existing destination files, write verification, and safe cancellation support.
- **Local Persistence & Portability**: Configurations and directory handles saved in **IndexedDB**, UI preferences in **LocalStorage**, plus JSON configuration **Import / Export** (serializable rules without filesystem handles).

## Browser Requirements

- Desktop **Google Chrome** or **Microsoft Edge** (Chromium-based browsers supporting `window.showDirectoryPicker`).
- Must be served over **HTTPS** or **localhost**.

## Local Development

```bash
npm install
npm run dev
```

### Run Tests

```bash
npm test
```

### Production Build & Preview

```bash
npm run build
npm run preview
```

## Deploying to Vercel

MergeFlow is a static Vite frontend application requiring zero backend services, databases, or environment variables:

1. Connect the repository to Vercel.
2. Select **Framework Preset**: `Vite`.
3. **Build Command**: `npm run build`
4. **Output Directory**: `dist`
5. Deploy (Vercel automatically serves over HTTPS).
