import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <main id="conteudo-principal" className="w-full max-w-md space-y-6">
        <div className="text-center">
          <Link
            href="/"
            className="text-xl font-bold tracking-tight text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          >
            Konnexy Menu
          </Link>
          <p className="mt-1 text-sm text-slate-600">
            Acesso operacional, administrativo e master
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Entrar na conta</CardTitle>
            <CardDescription>
              Use suas credenciais Neon Auth vinculadas ao estabelecimento.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
