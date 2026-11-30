import { redirect } from "next/navigation";

// La prueba virtual ahora es parte del Probador virtual.
export default function PruebaPage() {
  redirect("/probador");
}
