"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/button";
import { Input, Label } from "@/shared/ui/form-controls";

type AuthMode = "password" | "otp" | "signup";

export function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("otp");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError(null);
    setInfo(null);
    setOtpSent(false);
    setOtp("");
  }

  async function handlePasswordSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/v1/auth/sign-in", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(data?.error?.message ?? "Não foi possível entrar");
        return;
      }

      router.push("/acesso");
      router.refresh();
    } catch {
      setError("Erro de conexão ao autenticar");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOtpFlow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      if (!otpSent) {
        const response = await fetch("/api/v1/auth/otp/send", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email }),
        });

        if (!response.ok) {
          const data = (await response.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          setError(
            data?.error?.message ??
              "Não foi possível enviar o código para o e-mail informado",
          );
          return;
        }

        setOtpSent(true);
        setInfo("Código enviado! Verifique sua caixa de entrada e digite abaixo.");
        return;
      }

      const verifyRes = await fetch("/api/v1/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, otp }),
      });

      if (!verifyRes.ok) {
        const data = (await verifyRes.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(data?.error?.message ?? "Código inválido ou expirado");
        return;
      }

      router.push("/acesso");
      router.refresh();
    } catch {
      setError("Erro de conexão ao validar código");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/v1/auth/sign-up", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });

      const data = (await response.json().catch(() => null)) as {
        userId?: string;
        error?: { message?: string };
      } | null;

      if (!response.ok) {
        setError(data?.error?.message ?? "Não foi possível criar a conta");
        return;
      }

      setInfo(
        data?.userId
          ? `Conta criada! Seu User ID no Neon Auth: ${data.userId}`
          : "Conta criada com sucesso! Redirecionando...",
      );
      router.push("/acesso");
      router.refresh();
    } catch {
      setError("Erro de conexão ao criar conta");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Modo de autenticação"
        className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "password"}
          onClick={() => switchMode("password")}
          className={`min-h-10 rounded-md px-2 text-xs font-medium transition-colors ${
            mode === "password"
              ? "bg-white text-slate-950 shadow-xs"
              : "text-slate-600 hover:text-slate-950"
          }`}
        >
          Senha
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "otp"}
          onClick={() => switchMode("otp")}
          className={`min-h-10 rounded-md px-2 text-xs font-medium transition-colors ${
            mode === "otp"
              ? "bg-white text-slate-950 shadow-xs"
              : "text-slate-600 hover:text-slate-950"
          }`}
        >
          Sem Senha (OTP)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signup"}
          onClick={() => switchMode("signup")}
          className={`min-h-10 rounded-md px-2 text-xs font-medium transition-colors ${
            mode === "signup"
              ? "bg-white text-slate-950 shadow-xs"
              : "text-slate-600 hover:text-slate-950"
          }`}
        >
          Criar Conta
        </button>
      </div>

      {mode === "password" ? (
        <form onSubmit={handlePasswordSignIn} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="login-email">E-mail</Label>
            <Input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="equipe@estabelecimento.com.br"
              aria-invalid={error ? true : undefined}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="login-password">Senha</Label>
            <Input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={error ? true : undefined}
            />
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Entrando..." : "Entrar com Neon Auth"}
          </Button>
        </form>
      ) : null}

      {mode === "otp" ? (
        <form onSubmit={handleOtpFlow} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="otp-email">E-mail cadastrado no Neon Auth</Label>
            <Input
              id="otp-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@estabelecimento.com.br"
              disabled={otpSent}
            />
          </div>

          {otpSent ? (
            <div className="space-y-1.5">
              <Label htmlFor="otp-code">Código recebido por e-mail</Label>
              <Input
                id="otp-code"
                name="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="123456"
              />
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting
              ? "Processando..."
              : otpSent
                ? "Validar Código e Entrar"
                : "Enviar Código por E-mail"}
          </Button>
        </form>
      ) : null}

      {mode === "signup" ? (
        <form onSubmit={handleSignUp} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="signup-name">Nome</Label>
            <Input
              id="signup-name"
              name="name"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Seu nome"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signup-email">E-mail</Label>
            <Input
              id="signup-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@estabelecimento.com.br"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signup-password">Definir Senha (mín. 8 caracteres)</Label>
            <Input
              id="signup-password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Criando conta..." : "Criar Conta no Neon Auth"}
          </Button>
        </form>
      ) : null}

      <div aria-live="polite" className="space-y-2">
        {info ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
            {info}
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900"
          >
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
