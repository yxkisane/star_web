import { NextResponse } from "next/server";
import { registerSchema } from "@/lib/validators/auth";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, errors: parsed.error.flatten() }, { status: 400 });
    }
    // TODO: create user in DB. This is a mock.
    await new Promise((r) => setTimeout(r, 500));
    return NextResponse.json({ ok: true, message: "注册成功", user: { email: parsed.data.email, name: parsed.data.name } });
  } catch {
    return NextResponse.json({ ok: false, message: "请求错误" }, { status: 400 });
  }
}
