import { cn } from "cn";
import Image from "next/image";

export function Marca({ className, alt = "Financeiro" }: { className?: string; alt?: string }) {
  return (
    <span className={cn("block", className)}>
      <Image src="/marca/logo-fundo-escuro.svg" alt={alt} width={478} height={100} unoptimized
        className="block h-auto w-full [[data-theme=light]_&]:hidden" />
      <Image src="/marca/logo-fundo-claro.svg" alt={alt} width={478} height={100} unoptimized
        className="hidden h-auto w-full [[data-theme=light]_&]:block" />
    </span>
  );
}
