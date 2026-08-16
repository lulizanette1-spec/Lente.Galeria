export type PlanTier = "basic" | "plus";

export const PLAN_LIMITS: Record<PlanTier, { bytes: number; label: string; price: string }> = {
  // 800 MB era baixo demais para qualquer ensaio real (mesmo simples,
  // JPEG+RAW estoura fácil). Subimos para 20 GB mantendo o mesmo preço.
  basic: { bytes: 20 * 1024 * 1024 * 1024, label: "Basic", price: "R$ 99/mês" },
  plus: { bytes: 2 * 1024 * 1024 * 1024 * 1024, label: "Plus", price: "R$ 300/mês" },
};

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  if (n < 1024 * 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
  return `${(n / 1024 / 1024 / 1024 / 1024).toFixed(2)} TB`;
}
