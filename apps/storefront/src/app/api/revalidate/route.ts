import { NextRequest, NextResponse } from "next/server";
import { revalidateTag, revalidatePath } from "next/cache";

const REVALIDATE_SECRET = process.env.REVALIDATE_SECRET;

export async function POST(request: NextRequest) {
  if (!REVALIDATE_SECRET) {
    return NextResponse.json(
      { error: "Revalidation secret not configured" },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get("x-klarone-revalidate-secret");
  if (authHeader !== REVALIDATE_SECRET) {
    return NextResponse.json(
      { error: "Invalid revalidation secret" },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const { tags = [], paths = [] } = body;

    const revalidated: string[] = [];

    for (const tag of tags) {
      revalidateTag(tag, { expire: 0 });
      revalidated.push(`tag:${tag}`);
    }

    for (const path of paths) {
      revalidatePath(path);
      revalidated.push(`path:${path}`);
    }

    return NextResponse.json({ revalidated });
  } catch {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }
}