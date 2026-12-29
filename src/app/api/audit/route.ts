import { NextResponse } from "next/server";
import { runFullAudit } from "@/lib/audit";
import type { Strategy } from "@/lib/audit/types";
import { prospectFromAudit, readProspects, upsertProspect } from "@/lib/storage/prospects";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      url?: string;
      strategy?: Strategy;
      psiApiKey?: string;
      cruxApiKey?: string;
      skipPsi?: boolean;
      saveToProspects?: boolean;
    };

    if (!body.url || typeof body.url !== "string" || !body.url.trim()) {
      return NextResponse.json({ error: "Please provide a valid URL to audit." }, { status: 400 });
    }

    const audit = await runFullAudit({
      url: body.url.trim(),
      strategy: body.strategy === "desktop" ? "desktop" : "mobile",
      psiApiKey: body.psiApiKey,
      cruxApiKey: body.cruxApiKey,
      skipPsi: Boolean(body.skipPsi),
    });

    if (body.saveToProspects) {
      try {
        const existingList = await readProspects();
        const existing = existingList.find((p) => p.origin === audit.origin);
        const record = prospectFromAudit(audit, existing);
        await upsertProspect(record);
      } catch {
        // Ignore filesystem write errors in read-only serverless environments (client uses localStorage)
      }
    }

    return NextResponse.json(audit);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Audit failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
