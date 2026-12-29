import { NextResponse } from "next/server";
import type { AuditResult, ProspectRecord } from "@/lib/audit/types";
import {
  deleteProspect,
  isReadOnlyServerlessEnv,
  prospectFromAudit,
  readProspects,
  upsertProspect,
  writeProspects,
} from "@/lib/storage/prospects";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const prospects = await readProspects();
    return NextResponse.json({
      prospects,
      storage: isReadOnlyServerlessEnv() ? "browser-localStorage" : "local-json",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load prospects";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      audit?: AuditResult;
      prospect?: ProspectRecord;
    };

    if (body.audit) {
      const existingList = await readProspects();
      const existing = existingList.find((p) => p.origin === body.audit!.origin);
      const record = prospectFromAudit(body.audit, existing);
      const prospects = await upsertProspect(record);
      return NextResponse.json({ prospect: record, prospects });
    }

    if (body.prospect) {
      const prospects = await upsertProspect(body.prospect);
      return NextResponse.json({ prospect: body.prospect, prospects });
    }

    return NextResponse.json({ error: "Provide an audit or prospect payload." }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save prospect";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      id: string;
      updates: Partial<ProspectRecord>;
    };
    if (!body.id) {
      return NextResponse.json({ error: "Prospect id is required." }, { status: 400 });
    }
    const current = await readProspects();
    const idx = current.findIndex((p) => p.id === body.id || p.origin === body.id);
    if (idx < 0) {
      return NextResponse.json({ error: "Prospect not found." }, { status: 404 });
    }
    current[idx] = { ...current[idx], ...body.updates };
    await writeProspects(current);
    return NextResponse.json({ prospect: current[idx], prospects: current });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update prospect";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Prospect id query param is required." }, { status: 400 });
    }
    const prospects = await deleteProspect(id);
    return NextResponse.json({ prospects });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete prospect";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
