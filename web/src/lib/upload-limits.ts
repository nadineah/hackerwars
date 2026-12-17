/** How big an uploaded picture may be. Checked in the browser too: a larger one would hit the server's request limit first. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const tooBig = (f: File): string => (f.size > MAX_UPLOAD_BYTES ? `That file is ${(f.size / 1024 / 1024).toFixed(1)} MB. Pictures can be up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB: make it smaller and try again.` : '');
