import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getDataDir } from "@/lib/db";

const SAFE_SEGMENT = /^[a-zA-Z0-9._-]+$/;

function resolveMediaPath(runId: string, file: string): string | null {
  if (!SAFE_SEGMENT.test(runId) || !SAFE_SEGMENT.test(file)) {
    return null;
  }
  const primary = path.join(getDataDir(), "runs", runId, file);
  if (fs.existsSync(primary)) return primary;

  // Fallback for runs recorded in v0.1 before moving media out of public/
  const legacy = path.join(process.cwd(), "public", "runs", runId, file);
  if (fs.existsSync(legacy)) return legacy;

  return null;
}

function getContentType(file: string): string {
  const lower = file.toLowerCase();
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return "application/octet-stream";
}

export async function GET(
  request: Request,
  context: { params: Promise<{ runId: string; file: string }> }
) {
  const { runId, file } = await context.params;
  const fullPath = resolveMediaPath(runId, file);
  if (!fullPath) {
    return NextResponse.json({ error: "Media file not found." }, { status: 404 });
  }

  const stat = fs.statSync(fullPath);
  const fileSize = stat.size;
  const contentType = getContentType(file);
  const rangeHeader = request.headers.get("range");

  if (rangeHeader) {
    const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
      if (start >= fileSize || start > end) {
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${fileSize}` },
        });
      }
      const chunkSize = end - start + 1;
      const buffer = Buffer.alloc(chunkSize);
      const fd = fs.openSync(fullPath, "r");
      try {
        fs.readSync(fd, buffer, 0, chunkSize, start);
      } finally {
        fs.closeSync(fd);
      }

      return new Response(buffer, {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Range": `bytes ${start}-${end}/${fileSize}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(chunkSize),
          "Cache-Control": "public, max-age=3600",
        },
      });
    }
  }

  const fileBuffer = fs.readFileSync(fullPath);
  return new Response(fileBuffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(fileSize),
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
