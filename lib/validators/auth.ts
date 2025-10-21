import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().email({ message: "请输入有效邮箱" }),
  password: z.string().min(6, { message: "密码至少 6 位" }),
});

export const registerSchema = z
  .object({
    name: z.string().min(2, { message: "姓名至少 2 个字符" }),
    email: z.string().email({ message: "请输入有效邮箱" }),
    password: z.string().min(6, { message: "密码至少 6 位" }),
    confirmPassword: z.string().min(6, { message: "确认密码至少 6 位" }),
  // role 不再由前端选择，默认由后端设为 user
  role: z.enum(["admin", "user"]).optional(),
  })
  .refine((data: { password: string; confirmPassword: string }) => data.password === data.confirmPassword, {
    message: "两次密码不一致",
    path: ["confirmPassword"],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
