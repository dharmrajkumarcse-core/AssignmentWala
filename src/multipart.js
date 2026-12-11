/**
 * Minimal, memory-bounded multipart/form-data parser using built-in Node Buffers.
 * Enforces maxBodyBytes during streaming before parsing fields or files.
 */

export function readRequestBuffer(req, maxBodyBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBodyBytes) {
        settled = true;
        const err = new Error('Request payload too large.');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

export async function parseJsonBody(req, maxBytes = 256 * 1024) {
  const buf = await readRequestBuffer(req, maxBytes);
  if (buf.length === 0) return {};
  try {
    const parsed = JSON.parse(buf.toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    const err = new Error('Invalid JSON request body.');
    err.statusCode = 400;
    throw err;
  }
}

function extractBoundary(contentType = '') {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  return match ? match[1] || match[2] : null;
}

export async function parseMultipartForm(req, maxBodyBytes) {
  const contentType = req.headers['content-type'] || '';
  const boundary = extractBoundary(contentType);
  if (!boundary) {
    const err = new Error('Missing multipart/form-data boundary.');
    err.statusCode = 400;
    throw err;
  }

  const body = await readRequestBuffer(req, maxBodyBytes);
  const boundaryBuf = Buffer.from(`--${boundary}`);
  const headerSeparator = Buffer.from('\r\n\r\n');

  const fields = {};
  const files = {};

  let cursor = body.indexOf(boundaryBuf);
  while (cursor !== -1) {
    const afterBoundary = cursor + boundaryBuf.length;
    if (body.subarray(afterBoundary, afterBoundary + 2).equals(Buffer.from('--'))) {
      break;
    }

    const partStart = body.subarray(afterBoundary, afterBoundary + 2).equals(Buffer.from('\r\n'))
      ? afterBoundary + 2
      : afterBoundary;

    const nextBoundary = body.indexOf(boundaryBuf, partStart);
    if (nextBoundary === -1) break;

    // Trim trailing CRLF before the next boundary
    let partEnd = nextBoundary;
    if (body.subarray(partEnd - 2, partEnd).equals(Buffer.from('\r\n'))) {
      partEnd -= 2;
    }

    const part = body.subarray(partStart, partEnd);
    const sepIdx = part.indexOf(headerSeparator);
    if (sepIdx !== -1) {
      const headersText = part.subarray(0, sepIdx).toString('utf8');
      const contentBuf = part.subarray(sepIdx + headerSeparator.length);

      const nameMatch = /name="([^"]+)"/i.exec(headersText);
      const filenameMatch = /filename="([^"]*)"/i.exec(headersText);
      const mimeMatch = /content-type:\s*([^\r\n;]+)/i.exec(headersText);

      if (nameMatch) {
        const fieldName = nameMatch[1];
        if (filenameMatch) {
          if (filenameMatch[1]) {
            files[fieldName] = {
              filename: filenameMatch[1],
              mimeType: mimeMatch ? mimeMatch[1].trim() : 'application/octet-stream',
              buffer: Buffer.from(contentBuf),
            };
          }
        } else {
          fields[fieldName] = contentBuf.toString('utf8');
        }
      }
    }

    cursor = nextBoundary;
  }

  return { fields, files };
}

