import { NextResponse } from "next/server";
import { loginSchema } from "@/lib/validators/auth";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, errors: parsed.error.flatten() }, { status: 400 });
    }
    // TODO: connect real auth provider here.
    await new Promise((r) => setTimeout(r, 500));
    return NextResponse.json({ ok: true, message: "登录成功", user: { email: parsed.data.email } });
  } catch {
    return NextResponse.json({ ok: false, message: "请求错误" }, { status: 400 });
  }
}
