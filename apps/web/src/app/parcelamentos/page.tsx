import type { Metadata } from "next";
import { Parcelamentos } from "@/features/parcelamentos/parcelamentos";

export const metadata: Metadata = { title: "Parcelamentos" };

export default function PaginaParcelamentos() {
  return <Parcelamentos />;
}
